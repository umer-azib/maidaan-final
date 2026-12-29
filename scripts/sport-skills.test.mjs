import assert from "node:assert/strict";
import test from "node:test";
import { initialSelection, setSportLevel, sportsMissingLevel, tapSport } from "../mobile/utils/sportSkills.ts";

test("tapping selects, opens, then deselects a sport and keeps other levels", () => {
  let s = initialSelection();
  s = tapSport(s, "cricket");
  assert.deepEqual([s.sports, s.openSport], [["cricket"], "cricket"]);
  assert.deepEqual(sportsMissingLevel(s), ["cricket"]);
  s = setSportLevel(s, "advanced");
  s = tapSport(s, "football");
  assert.equal(s.openSport, "football");
  assert.deepEqual(sportsMissingLevel(s), ["football"]);
  s = setSportLevel(s, "beginner");
  // Another selected sport only opens, with its saved level.
  s = tapSport(s, "cricket");
  assert.equal(s.openSport, "cricket");
  assert.deepEqual(s.skills, { cricket: "advanced", football: "beginner" });
  // The open sport is deselected.
  s = tapSport(s, "cricket");
  assert.deepEqual([s.sports, s.skills, s.openSport], [["football"], { football: "beginner" }, "football"]);
  s = tapSport(s, "football");
  assert.deepEqual([s.sports, s.openSport], [[], null]);
});

test("a deselected sport needs a new level when chosen again", () => {
  let s = initialSelection(["padel"], { padel: "advanced" });
  s = tapSport(tapSport(s, "padel"), "padel");
  assert.deepEqual(sportsMissingLevel(s), ["padel"]);
});

test("older profiles start with their single level on every sport", () => {
  const s = initialSelection(["padel", "cricket"], {}, "intermediate");
  assert.deepEqual(s.skills, { padel: "intermediate", cricket: "intermediate" });
});
