import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

// Fake values only. Every Supabase variable is set explicitly, so backend/.env is never used.
function start(env: Record<string, string>) {
  return spawnSync(process.execPath, ["--import", "tsx", "src/server.ts"], {
    cwd: resolve(__dirname, ".."),
    encoding: "utf8",
    timeout: 40000,
    env: {
      ...process.env,
      SKIP_SERVER_LISTEN: "true",
      NODE_ENV: "production",
      APP_DATA_MODE: "production",
      SUPABASE_URL: "https://test.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
      SUPABASE_PUBLISHABLE_KEY: "",
      SUPABASE_ANON_KEY: "",
      ...env,
    },
  });
}

test("the server refuses to start without the publishable key", () => {
  for (const env of [
    {},
    { SUPABASE_PUBLISHABLE_KEY: "your-publishable-key" },
    // No Supabase URL, so this development start cannot reach any project.
    { NODE_ENV: "development", APP_DATA_MODE: "development", SUPABASE_URL: "" },
  ]) {
    const result = start(env);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Cannot start: SUPABASE_PUBLISHABLE_KEY is missing/);
    assert.doesNotMatch(result.stdout + result.stderr, /sb_secret_test/);
  }
});

test("the server passes startup checks when the publishable key is set", () => {
  const result = start({ SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test" });
  assert.doesNotMatch(result.stderr, /Cannot start|FATAL/);
  assert.match(result.stdout, /APP_DATA_MODE=production/);
});
