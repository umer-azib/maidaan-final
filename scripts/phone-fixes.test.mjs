import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { clockTime, dateAndTime, fullDate, timeOrDate } from "../mobile/utils/pakistanTime.ts";
import { realPhone } from "../mobile/utils/realPhone.ts";
import { fetchWithLimit, withTimeLimit } from "../mobile/utils/timeLimit.ts";

const sources = fs
  .globSync("mobile/{app,components}/**/*.tsx", { cwd: new URL("..", import.meta.url) })
  .map((file) => [file, fs.readFileSync(new URL("../" + file.replaceAll("\\", "/"), import.meta.url), "utf8")]);

test("times are Pakistan time in every phone time zone", () => {
  const before = process.env.TZ;
  for (const zone of ["America/Los_Angeles", "Asia/Karachi", "Pacific/Auckland"]) {
    process.env.TZ = zone;
    assert.equal(dateAndTime("2026-12-30T02:18:00Z"), "30 Dec, 7:18 AM");
    assert.equal(fullDate("2026-12-31T19:00:00Z"), "1 Jan 2027");
    assert.equal(clockTime("2026-12-30T19:05:00Z"), "12:05 AM");
    const now = Date.parse("2026-12-30T02:18:00Z");
    assert.equal(timeOrDate("2026-12-29T19:00:00Z", now), "12:00 AM");
    assert.equal(timeOrDate("2026-12-29T18:59:00Z", now), "29 Dec");
  }
  if (before === undefined) delete process.env.TZ;
  else process.env.TZ = before;
  assert.equal(dateAndTime(null), "");
  assert.equal(dateAndTime("not a date"), "");
});

test("no screen formats a time with the phone's own time zone", () => {
  for (const [file, code] of sources)
    for (const call of code.matchAll(/new Date\([^;]{0,60}?\)\.toLocale(?:Date|Time)?String\([^;]{0,160}/g))
      assert.match(call[0], /Asia\/Karachi/, file);
});

test("placeholder phone numbers are hidden", () => {
  assert.equal(realPhone("+920000000012"), null);
  assert.equal(realPhone(undefined), null);
  assert.equal(realPhone("+92 300 1234567"), "+92 300 1234567");
});

test("spacing and keyboard handling work on Android", () => {
  assert.ok(sources.length > 60);
  for (const [file, code] of sources) {
    // NativeWind drops space-x and space-y on Android; gap works everywhere.
    assert.doesNotMatch(code, /\bspace-[xy]-\d/, file);
    assert.doesNotMatch(code, /"padding"\s*:\s*undefined/, file);
  }
  // A Modal window gets no room for the keyboard on Android, so fields belong in FormModal.
  for (const [file, code] of sources)
    for (const modal of code.matchAll(/<Modal\b[\s\S]*?<\/Modal>/g)) assert.doesNotMatch(modal[0], /<(TextInput|FormInput|SearchBar)\b/, file);
});

test("work that never ends is stopped with a clear message", async () => {
  await assert.rejects(withTimeLimit(new Promise(() => {}), 20, "Too slow"), /Too slow/);
  assert.equal(await withTimeLimit(Promise.resolve(7), 1000, "Too slow"), 7);
});

test("a sign-in request can still be cancelled by its caller", async (t) => {
  t.mock.method(globalThis, "fetch", (_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted")))));
  const caller = new AbortController();
  const request = fetchWithLimit("https://example.test", { signal: caller.signal });
  caller.abort();
  await assert.rejects(request, /aborted/);
});
