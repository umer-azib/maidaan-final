/**
 * Creates the nine test accounts, then tops up matches.
 * Safe to run again: it never deletes or overwrites anything. See topUp.ts for the rules.
 */
import http from "node:http";
import { createClient } from "@supabase/supabase-js";
import app from "../../src/app.js";
import { supabaseAdmin } from "../../src/lib/supabase.js";
import { SupabaseRepo } from "../../src/models/supabaseRepo.js";
import { accountKey, type AccountKey } from "./content.js";
import { SEED_MARK, allUsers, isSeedUser, readLogins, requireTestProject, type Login } from "./shared.js";
import { topUp, type Call, type SeedState } from "./topUp.js";

const accounts = {} as Record<AccountKey, { id: string; token: string }>;
const state = {} as Record<AccountKey, SeedState>;
let base = "";

/** Uses the app's own API, so seeded data passes the same rules as real users. */
const call: Call = async (who, method, path, body, venueId) => {
  const response = await fetch(base + path, {
    method,
    headers: {
      Authorization: `Bearer ${accounts[who].token}`,
      "Content-Type": "application/json",
      ...(venueId ? { "X-Venue-Id": venueId } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await response.json()) as any;
  if (!response.ok) throw new Error(`${who} ${method} ${path}: ${response.status} ${data.error || ""}`);
  return data;
};

async function signIn(login: Login, existing: Awaited<ReturnType<typeof allUsers>>) {
  const found = existing.find((user) => user.email === login.email);
  if (found && !isSeedUser(found)) throw new Error(`${login.email} already exists and was not created by this command.`);
  let id = found?.id;
  if (!id) {
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email: login.email,
      password: login.password,
      email_confirm: true,
      user_metadata: { name: login.name },
      app_metadata: SEED_MARK,
    });
    if (error || !data.user) throw new Error(`${login.email}: ${error?.message}`);
    id = data.user.id;
  }
  const publicKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;
  const client = createClient(process.env.SUPABASE_URL!, publicKey!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.signInWithPassword({ email: login.email, password: login.password });
  // Never reset a password: the file and the account must already agree.
  if (error || !data.session) throw new Error(`${login.email} cannot log in with the password in the file: ${error?.message}`);
  if (!(await SupabaseRepo.getProfile(id))) {
    await SupabaseRepo.createProfile({ id, name: login.name, email: login.email, role: login.role });
    if (login.role === "ADMIN") await SupabaseRepo.setOnboardingCompleted(id, true);
  }
  state[accountKey(login.email)] = (found?.app_metadata?.maidaan_seed as SeedState) || {};
  accounts[accountKey(login.email)] = { id, token: data.session.access_token };
  return !found;
}

async function save(who: AccountKey, next: SeedState) {
  const { error } = await supabaseAdmin.auth.admin.updateUserById(accounts[who].id, { app_metadata: { maidaan_seed: next } });
  if (error) throw new Error(`${who}: ${error.message}`);
}

async function markDemo(venueId: string) {
  const { error } = await supabaseAdmin.from("hub_owner_profiles").update({ is_demo: true }).eq("user_id", venueId);
  if (error) throw new Error(`Venue ${venueId}: ${error.message}`);
}

async function main() {
  requireTestProject();
  const logins = readLogins();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  try {
    const existing = await allUsers();
    let created = 0;
    for (const login of logins) if (await signIn(login, existing)) created++;
    console.log(`Accounts: ${created} created, ${logins.length - created} already there. All 9 can log in.`);
    const ids = Object.fromEntries(Object.entries(accounts).map(([key, account]) => [key, account.id])) as Record<AccountKey, string>;
    const added = await topUp({ call, ids, state, save, markDemo, log: console.log });
    console.log(`Added ${added.matches} matches. Nothing existing was changed.`);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}
main().then(
  () => process.exit(0),
  (error) => {
    console.error(error.message);
    process.exit(1);
  },
);
