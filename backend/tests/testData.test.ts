import { test } from "node:test";
import assert from "node:assert/strict";
process.env.NODE_ENV = "test";
import { parseSpace, parseVenue } from "../src/controllers/venueController.js";
import { isInBox, serviceLocation } from "../src/config/locations.js";
import { drawAvatar } from "../scripts/testData/avatar.js";
import { drawCourt } from "../scripts/testData/courtPhoto.js";
import { FIRST_VENUES, matches, players, venueDescription, venues } from "../scripts/testData/content.js";
import { isTestProject, parseLogins } from "../scripts/testData/shared.js";

const block = (n: number, role = "PLAYER") =>
  `${n}. ${role}\r\nName:     Person ${n}\r\nEmail:    p${n}@example.com\r\nPassword: Not-Real-${n}!\r\n--------------------------------------------------\r\n`;

test("commands only accept the one test project", () => {
  assert.equal(isTestProject("https://lkcypknhjsjswsctvlpn.supabase.co"), true);
  for (const url of [undefined, "", "https://other.supabase.co", "https://lkcypknhjsjswsctvlpn.supabase.co.evil.test"])
    assert.equal(isTestProject(url), false);
});

test("exactly nine complete logins are read and added accounts are ignored", () => {
  const nine = Array.from({ length: 9 }, (_, i) => block(i + 1, i ? "PLAYER" : "ADMIN")).join("");
  const logins = parseLogins(`Title\r\n----------\r\n${nine}\r\nEXTRA ACCOUNTS\r\n${block(10)}`);
  assert.deepEqual([logins.length, logins[0].role, logins[8].password], [9, "ADMIN", "Not-Real-9!"]);
  assert.throws(() => parseLogins(nine + block(10)), /exactly 9/);
  assert.throws(() => parseLogins(nine.replace("Password: Not-Real-3!", "Password:")), /incomplete/);
});

test("sample content follows the app's own rules", () => {
  assert.equal(venues.length, 25);
  assert.equal(new Set(venues.map((venue) => venue.name)).size, venues.length);
  assert.ok(venues.filter((venue) => venue.pending).length >= 3);
  assert.deepEqual(new Set(venues.flatMap((venue) => venue.courts.map((court) => court.sport))).size, 4);
  assert.ok(venues.filter((venue) => venue.owner === "owner2").length >= 2);
  for (const venue of venues) {
    const { area, subArea } = serviceLocation("lahore", venue.areaId, venue.subAreaId);
    assert.ok(area && Boolean(subArea) === Boolean(venue.subAreaId), venue.name);
    // A venue that does not exist says so in its name.
    assert.equal(/^Demo /.test(venue.name), !venue.osm, venue.name);
    // Every venue added since then has its pin inside the area it is labelled with.
    const { box } = subArea ?? area!;
    if (!FIRST_VENUES.includes(venue.name) && box) assert.ok(isInBox(box, venue.latitude, venue.longitude), `${venue.name} is outside ${area!.name}`);
    parseVenue({ ...venue, photoUrls: [], location: venue.address, contactNumber: "+920000000011", sports: venue.courts.map((c) => c.sport), description: venueDescription(venue), cityId: "lahore" }, "x");
    for (const court of venue.courts) parseSpace({ ...court, name: "Court" }, "x");
  }
  assert.equal(matches.length, 16);
  assert.equal(new Set(matches.map((match) => match.sport)).size, 4);
  assert.ok(matches.filter((match) => !match.players.includes("player1")).length >= 10);
  for (const match of matches) {
    assert.ok(match.players.length + 1 < match.total, match.title);
    assert.ok(venues.some((venue) => venue.name === match.venue && !venue.pending), match.venue);
  }
  const png = drawAvatar(players.player1!.look);
  assert.equal(png.subarray(1, 4).toString(), "PNG");
  assert.equal(drawCourt("padel").subarray(1, 4).toString(), "PNG");
});
