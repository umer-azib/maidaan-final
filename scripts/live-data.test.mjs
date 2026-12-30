import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

// The app must show Supabase data only, never bundled sample matches or players.
const root = path.resolve(import.meta.dirname, "../mobile");
const files = ["app", "components", "constants", "services", "store", "utils", "config"].flatMap((dir) =>
  fs
    .readdirSync(path.join(root, dir), { recursive: true })
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => path.join(root, dir, name)),
);

test("the app contains no bundled sample fixtures", () => {
  assert.ok(files.length > 50);
  assert.equal(fs.existsSync(path.join(root, "demo")), false);
  for (const file of files) {
    const source = fs.readFileSync(file, "utf8");
    assert.doesNotMatch(source, /isDemo|DEMO_(?!MAP_ID)|demo-match-|\/demo\/|sample fixture|SAMPLE FIXTURE/, file);
  }
});

test("Discover explains an empty database instead of inventing matches", () => {
  const discover = fs.readFileSync(path.join(root, "app/(tabs)/discover.tsx"), "utf8");
  assert.match(discover, /No Upcoming Matches/);
  // The filters go to the server, so what is shown always comes from the database.
  assert.match(discover, /matchService\.getMatches\(filters\)/);
});
