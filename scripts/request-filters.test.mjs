import assert from "node:assert/strict";
import test from "node:test";
import { requestAction, requestFilter } from "../mobile/utils/requestFilters.ts";
import { formatMatchWhen } from "../mobile/utils/matchSchedule.ts";
import { placeLabel } from "../mobile/utils/areaLabel.ts";

const open = { slotsOpen: 2, isClosed: false };
const base = { status: "PENDING", isParticipant: false, activeInvite: null, invitesBlocked: false, previouslyRejected: false };

test("every status has one filter and quiet requests go to Spam", () => {
  const seen = { PENDING: "pending", INVITED: "invited", ACCEPTED: "joined", LEFT: "joined", REJECTED: "rejected", DECLINED: "declined", EXPIRED: "expired" };
  for (const [status, filter] of Object.entries(seen)) assert.equal(requestFilter({ status, isSpam: false }), filter);
  assert.equal(requestFilter({ status: "PENDING", isSpam: true }), "spam");
  assert.equal(requestFilter({ status: "INVITED", isSpam: true }), "invited");
});

test("the captain sees Approve once, then invites", () => {
  assert.deepEqual(requestAction(base, open), { label: "Approve", invites: false });
  assert.deepEqual(requestAction({ ...base, previouslyRejected: true }, open), { label: "Approve and invite", invites: true });
  for (const status of ["REJECTED", "EXPIRED", "DECLINED", "LEFT"])
    assert.deepEqual(requestAction({ ...base, status }, open), { label: "Re-invite", invites: true });
});

test("no action when it cannot work", () => {
  const rejected = { ...base, status: "REJECTED" };
  assert.match(requestAction(rejected, { slotsOpen: 0 }).blocked, /full/);
  assert.match(requestAction(rejected, { slotsOpen: 2, isClosed: true }).blocked, /closed/);
  assert.match(requestAction({ ...rejected, invitesBlocked: true }, open).blocked, /does not want/);
  assert.match(requestAction({ ...rejected, activeInvite: { status: "SENT" } }, open).blocked, /Waiting/);
  assert.match(requestAction({ ...rejected, isParticipant: true }, open).blocked, /in the match/);
});

test("an area is never repeated", () => {
  assert.equal(placeLabel("Gulberg", "Gulberg"), "Gulberg");
  assert.equal(placeLabel("Gulberg, Lahore", "gulberg"), "Gulberg, Lahore");
});

test("match times read like a calendar and unknown values are kept", () => {
  assert.equal(formatMatchWhen("2027-01-03", "18:00:00"), "Sun 3 Jan, 6:00 PM");
  assert.equal(formatMatchWhen("2027-01-05", "00:05"), "Tue 5 Jan, 12:05 AM");
  assert.equal(formatMatchWhen("Tonight", "8 PM"), "Tonight, 8 PM");
  assert.equal(formatMatchWhen(undefined, "12:00"), "12:00 PM");
});
