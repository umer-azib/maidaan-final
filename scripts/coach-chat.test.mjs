import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const read = (file) => fs.readFileSync(new URL("../" + file, import.meta.url), "utf8");
const { outputText } = ts.transpileModule(read("mobile/utils/coachChat.ts"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
const exports = {};
vm.runInNewContext(outputText, { exports });
const { mergeCoachThreads, inNewestChat, startAfter, failedQuestion, threadsToExtend, suggestions } = exports;
const plain = (value) => JSON.parse(JSON.stringify(value));

const message = (id, role, turn, extra = {}) => ({ id, role, clientMessageId: turn, text: turn, details: {}, createdAt: `2026-12-30T10:00:${String(id).padStart(2, "0").slice(-2)}Z`, ...extra });
const thread = (messages = [], extra = {}) => ({ messages, nextBefore: null, sending: false, failedTurn: null, ...extra });
const threads = (some) => ({ cricket: thread(), football: thread(), padel: thread(), badminton: thread(), ...some });
const ids = (list) => plain(list.map((item) => item.id));

test("changing the sport keeps one chat, in the order things were said", () => {
  const all = mergeCoachThreads(threads({
    cricket: thread([message("1", "user", "a"), message("2", "assistant", "a"), message("5", "user", "c"), message("6", "assistant", "c")]),
    padel: thread([message("3", "user", "b"), message("4", "assistant", "b"), message("7", "assistant", "x", { details: { error: true } })]),
  }));
  assert.deepEqual(ids(all), ["1", "2", "3", "4", "5", "6"]);
  assert.deepEqual(plain(all.map((item) => item.sport)), ["cricket", "cricket", "padel", "padel", "cricket", "cricket"]);
});

test("a question being sent comes last, even when the device's clock is slow", () => {
  const sending = thread([message("pending-n", "user", "n", { createdAt: "2020-01-01T00:00:00Z" })], { sending: true });
  assert.deepEqual(ids(mergeCoachThreads(threads({ cricket: thread([message("1", "user", "a")]), padel: sending }))), ["1", "pending-n"]);
});

test("New chat hides earlier messages without deleting them, and they can come back", () => {
  const before = threads({ cricket: thread([message("1", "user", "a"), message("2", "assistant", "a")]), padel: thread([message("pending-f", "user", "f")]) });
  const start = startAfter(mergeCoachThreads(before));
  assert.equal(mergeCoachThreads(before).filter((item) => inNewestChat(item, start)).length, 0);
  before.padel.messages.push(message("9", "user", "new"));
  assert.deepEqual(ids(mergeCoachThreads(before).filter((item) => inNewestChat(item, start))), ["9"]);
  assert.equal(mergeCoachThreads(before).filter((item) => inNewestChat(item, null)).length, 4);
});

test("older messages appear only when no turn would be missing between them", () => {
  const some = threads({ cricket: thread([message("50", "user", "c")], { nextBefore: "50" }), padel: thread([message("10", "user", "a"), message("60", "user", "b")]) });
  assert.deepEqual(ids(mergeCoachThreads(some)), ["50", "60"]);
  assert.deepEqual(plain(threadsToExtend(some)), ["cricket"]);
});

test("Try again is offered only for the last question", () => {
  const failed = thread([message("3", "user", "b")], { failedTurn: { text: "b", clientMessageId: "b" } });
  const last = threads({ padel: failed });
  assert.deepEqual(plain(failedQuestion(mergeCoachThreads(last), last)), { text: "b", clientMessageId: "b", sport: "padel" });
  const answeredSince = threads({ padel: failed, cricket: thread([message("4", "user", "c"), message("5", "assistant", "c")]) });
  assert.equal(failedQuestion(mergeCoachThreads(answeredSince), answeredSince), null);
});

test("the four suggestions ask about the chosen sport", () => {
  assert.deepEqual(plain(suggestions("padel").map((item) => item.label)), ["Find me a court", "Show my bookings", "Improve my game", "Find a match"]);
  for (const sport of ["cricket", "football", "padel", "badminton"])
    assert.equal(suggestions(sport).filter((item) => item.question.includes(sport)).length, 3);
});

test("voice is gone from the app, its settings and its words", () => {
  const files = fs.readdirSync(new URL("../mobile", import.meta.url), { recursive: true })
    .filter((name) => /\.(tsx?|js|json)$/.test(name) && !/node_modules|\.expo|dist|package-lock|supabase/.test(name));
  assert.ok(files.length > 100);
  for (const name of files) {
    const words = read("mobile/" + name.replaceAll("\\", "/")).replace("android.permission.RECORD_AUDIO", "");
    assert.doesNotMatch(words, /\bvoice\b|expo-speech|speechRecognition|microphone|RECORD_AUDIO|"mic"/i, name);
  }
});
