import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { drawerGroups, roleNames } from "../mobile/utils/drawerLinks.ts";
import { sortMyMatches } from "../mobile/utils/myMatches.ts";

const titles = (...roles) => drawerGroups(roles).flatMap((group) => group.links.map((link) => link.title));

test("each role gets its own menu", () => {
  const player = ["My Matches", "My Bookings", "Notifications", "Edit Profile", "Help"];
  assert.deepEqual(titles("PLAYER"), player);
  const captain = titles("PLAYER", "TEAM_CAPTAIN");
  for (const title of [...player, "Captain Desk", "Matches I Manage", "Join Requests", "My Team"]) assert.ok(captain.includes(title), title);
  assert.deepEqual(titles("HUB_OWNER"), ["My Venues", "Venue Bookings", "Notifications", "Edit Profile", "Help"]);
  assert.deepEqual(titles("ADMIN"), ["Admin Center", "Accounts", "Venue Approvals", "Reports", "Support Inbox", "Booking Refunds", "Notifications"]);
});

test("several roles never repeat a group or a link, and every link has a page", () => {
  const all = drawerGroups(["PLAYER", "TEAM_CAPTAIN", "HUB_OWNER", "ADMIN", "PLAYER"]);
  const links = all.flatMap((group) => group.links);
  assert.equal(new Set(all.map((group) => group.title)).size, all.length);
  assert.equal(new Set(links.map((link) => link.title)).size, links.length);
  assert.equal(new Set(links.map((link) => link.href)).size, links.length);
  for (const { href } of links) {
    if (!href) continue;
    const page = new URL("../mobile/app" + href.split("?")[0], import.meta.url);
    assert.ok(fs.existsSync(new URL(page + ".tsx")) || fs.existsSync(new URL(page + "/index.tsx")), href);
  }
  assert.equal(roleNames(["PLAYER", "TEAM_CAPTAIN", "PLAYER"]), "Player · Captain");
});

test("matches, requests and invites go to the right tab with the right action", () => {
  const now = Date.parse("2027-01-10T12:00:00+05:00");
  const match = (id, more) => ({ id, title: id, sport: "cricket", venueName: "Court", area: "", date: "2027-01-12", startTime: "18:00", status: "OPEN", isCaptain: false, started: false, ...more });
  const request = (id, matchId, status, createdAt = "2027-01-01T00:00:00Z", more) => ({ id, matchId, status, createdAt, matchTitle: matchId, venueName: "Court", date: "2027-01-12", startTime: "18:00:00", ...more });
  const invite = (id, matchId) => ({ id, matchId, matchTitle: matchId, venueName: "Court", date: "2027-01-12", startTime: "18:00" });
  const tabs = sortMyMatches({
    matches: [
      match("in"), match("mine", { isCaptain: true, date: "2027-01-11" }), match("now", { started: true, date: "2027-01-10", startTime: "11:00" }),
      match("old", { started: true, date: "2027-01-08" }), match("off", { status: "CANCELLED" }), match("done", { status: "COMPLETED", date: "2027-01-05" }),
    ],
    requests: [
      request("r1", "waiting", "PENDING"), request("r0", "waiting", "REJECTED", "2026-12-30T00:00:00Z"),
      request("r2", "in", "ACCEPTED"), request("r3", "no", "REJECTED"), request("r4", "asked", "INVITED"),
      request("r5", "late", "PENDING", undefined, { date: "2027-01-09" }), request("r6", "lapsed", "INVITED"),
    ],
    invites: [invite("i1", "asked")],
  }, now);
  const short = (rows) => rows.map((row) => [row.matchId, row.status, row.action, row.actionId]);
  assert.deepEqual(short(tabs.upcoming), [["now", "Started", null, undefined], ["mine", "Open", "SEE_REQUESTS", undefined], ["in", "You're in", "LEAVE", undefined]]);
  assert.deepEqual(short(tabs.requests), [["asked", "Invited", "ANSWER_INVITE", "i1"], ["waiting", "Waiting", "CANCEL_REQUEST", "r1"]]);
  assert.deepEqual(Object.fromEntries(tabs.history.map((row) => [row.matchId, row.status])), { off: "Cancelled", no: "Not accepted", lapsed: "Request ended", late: "No answer", old: "Ended", done: "Completed" });
});
