/** Asks for a name and role, creates a confirmed account and saves its login in TEST-LOGINS.local.txt. */
import crypto from "node:crypto";
import fs from "node:fs";
import readline from "node:readline/promises";
import { supabaseAdmin } from "../../src/lib/supabase.js";
import { SupabaseRepo } from "../../src/models/supabaseRepo.js";
import { LOGIN_FILE, requireTestProject, type AccountRole } from "./shared.js";

const ROLES: Record<string, { role: AccountRole; label: string; key: string }> = {
  player: { role: "PLAYER", label: "PLAYER", key: "player" },
  captain: { role: "TEAM_CAPTAIN", label: "TEAM CAPTAIN", key: "captain" },
  "venue owner": { role: "HUB_OWNER", label: "VENUE OWNER", key: "owner" },
};

async function main() {
  requireTestProject();
  if (!fs.existsSync(LOGIN_FILE)) throw new Error("TEST-LOGINS.local.txt was not found in the project folder.");
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  const lines = prompt[Symbol.asyncIterator]();
  const ask = async (question: string) => {
    process.stdout.write(question);
    return String((await lines.next()).value ?? "").replace(/\s+/g, " ").trim();
  };
  const name = await ask("Full name: ");
  const choice = ROLES[(await ask("Role (player, captain or venue owner): ")).toLowerCase()];
  prompt.close();
  if (name.length < 2 || name.length > 80) throw new Error("Enter a name of 2 to 80 characters.");
  if (!choice) throw new Error("Choose player, captain or venue owner.");

  const email = `${choice.key}.${crypto.randomBytes(3).toString("hex")}.maidaan@example.com`;
  const password = `${crypto.randomBytes(12).toString("base64url")}-aA1!`;
  const { data, error } = await supabaseAdmin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { name }, app_metadata: { maidaan_test_data: "added" },
  });
  if (error || !data.user) throw new Error(error?.message || "The account could not be created.");
  try {
    await SupabaseRepo.createProfile({ id: data.user.id, name, email, role: choice.role });
    fs.appendFileSync(
      LOGIN_FILE,
      `\n--------------------------------------------------\n${choice.label}\nName:     ${name}\nEmail:    ${email}\nPassword: ${password}\n`,
    );
  } catch (failure) {
    await supabaseAdmin.auth.admin.deleteUser(data.user.id);
    throw failure;
  }
  console.log(`Created ${email}. The password is in TEST-LOGINS.local.txt.`);
}
main().then(
  () => process.exit(0),
  (error) => {
    console.error(error.message);
    process.exit(1);
  },
);
