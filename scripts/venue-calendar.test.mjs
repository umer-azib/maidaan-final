import assert from "node:assert/strict";
import test from "node:test";
import { addDays, clockLabel, dayLabel, findSlots, monthWeeks, moveMonth, pakistanToday, slotTime, stateLabel, stateNow } from "../mobile/utils/venueCalendar.ts";

test("days and times are Pakistan time", () => {
  assert.equal(pakistanToday(Date.parse("2026-12-30T18:59:00Z")), "2026-12-30");
  assert.equal(pakistanToday(Date.parse("2026-12-30T19:00:00Z")), "2026-12-31");
  assert.equal(addDays("2026-12-30", 60), "2027-02-28");
  assert.equal(slotTime("2027-01-01T14:00:00+00:00"), "7:00 PM");
  assert.equal(slotTime("2027-01-01T19:30:00Z"), "12:30 AM");
  assert.deepEqual(["07:00", "12:30", "23:00", "24:00"].map(clockLabel), ["7:00 AM", "12:30 PM", "11:00 PM", "midnight"]);
  assert.equal(dayLabel("2027-01-02"), "Saturday 2 January");
});

test("the month grid starts on Sunday and has every day once", () => {
  const weeks = monthWeeks("2027-01");
  assert.ok(weeks.every((week) => week.length === 7));
  assert.equal(weeks[0].indexOf("2027-01-01"), 5);
  assert.equal(weeks.flat().filter(Boolean).length, 31);
  assert.equal(monthWeeks("2028-02").flat().filter(Boolean).length, 29);
  assert.deepEqual([moveMonth("2026-12", 1), moveMonth("2027-01", -1)], ["2027-01", "2026-12"]);
});

test("a started slot says the time passed, whatever it was before", () => {
  const startsAt = "2027-01-01T14:00:00Z", start = Date.parse(startsAt);
  for (const state of ["AVAILABLE", "BOOKED", "OPEN_MATCH", "MATCH_FULL", "CLOSED"]) {
    assert.equal(stateNow({ startsAt, state }, start - 1), state);
    assert.equal(stateNow({ startsAt, state }, start), "PASSED");
  }
  assert.equal(stateLabel("PASSED", null), "Time passed");
  assert.deepEqual([1, 3].map((n) => stateLabel("OPEN_MATCH", n)), ["Open match, 1 spot left", "Open match, 3 spots left"]);
});

test("a Book link chooses its hours only while all of them are free", () => {
  const slot = (hour, state = "AVAILABLE") => ({ startsAt: `2027-01-05T${hour}:00:00+05:00`, state, price: 3000 });
  const day = { courts: [{ id: "a", slots: [slot("18"), slot("19"), slot("20", "BOOKED")] }] };
  const wanted = (startsAt, hours, courtId = "a") => findSlots(day, { courtId, startsAt, hours })?.slots.length ?? null;
  assert.equal(wanted("2027-01-05T13:00:00.000Z", 2), 2);
  assert.equal(wanted("2027-01-05T14:00:00.000Z", 2), null, "the second hour is booked");
  assert.equal(wanted("2027-01-05T15:00:00.000Z", 2), null, "the day ends first");
  assert.equal(wanted("2027-01-05T13:00:00.000Z", 1, "b"), null);
});
