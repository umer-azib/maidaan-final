import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { allowsMemoryStores } from "../../src/config/runtime.js";
import { supabaseAdmin } from "../../src/lib/supabase.js";

/** The only Supabase project these commands may touch. */
const TEST_PROJECT = "lkcypknhjsjswsctvlpn";
export const LOGIN_FILE = fileURLToPath(new URL("../../../TEST-LOGINS.local.txt", import.meta.url));

export type AccountRole = "ADMIN" | "HUB_OWNER" | "TEAM_CAPTAIN" | "PLAYER";
export interface Login {
  role: AccountRole;
  name: string;
  email: string;
  password: string;
}
const ROLE_LABELS: Record<string, AccountRole> = {
  ADMIN: "ADMIN",
  "VENUE OWNER": "HUB_OWNER",
  "TEAM CAPTAIN": "TEAM_CAPTAIN",
  PLAYER: "PLAYER",
};

export function isTestProject(url: string | undefined): boolean {
  try {
    return new URL(url || "").hostname === `${TEST_PROJECT}.supabase.co`;
  } catch {
    return false;
  }
}

export function requireTestProject(): void {
  if (!isTestProject(process.env.SUPABASE_URL) || allowsMemoryStores())
    throw new Error("Stopped: these commands only run on the Maidaan test project set in backend/.env.");
}

/** Reads the nine numbered logins. Accounts added later are listed below them and are left alone. */
export function parseLogins(content: string): Login[] {
  const main = content.split(/^EXTRA ACCOUNTS/m)[0];
  const logins = main.split(/^-{10,}\s*$/m).flatMap((block) => {
    const heading = block.match(/^\s*\d+\.\s+(.+?)\s*$/m);
    if (!heading) return [];
    const field = (label: string) => block.match(new RegExp(`^${label}:[ \\t]*(.+?)\\s*$`, "m"))?.[1] || "";
    const login = {
      role: ROLE_LABELS[heading[1]],
      name: field("Name"),
      email: field("Email").toLowerCase(),
      password: field("Password"),
    };
    if (!login.role || !login.name || !login.email || !login.password)
      throw new Error(`Account "${heading[1]}" in TEST-LOGINS.local.txt is incomplete.`);
    return [login];
  });
  if (logins.length !== 9 || new Set(logins.map((login) => login.email)).size !== 9)
    throw new Error("TEST-LOGINS.local.txt must list exactly 9 different accounts.");
  return logins;
}
export const readLogins = () => parseLogins(fs.readFileSync(LOGIN_FILE, "utf8"));

export async function allUsers() {
  const users = [];
  for (let page = 1; ; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    users.push(...data.users);
    if (data.users.length < 200) return users;
  }
}

/** Only accounts created by the seed carry this server-side mark. */
export const SEED_MARK = { maidaan_test_data: "seed" };
export const isSeedUser = (user: { app_metadata?: Record<string, unknown> }) =>
  user.app_metadata?.maidaan_test_data === "seed";
