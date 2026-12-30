import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { FOOTER_TABS, openTab, showsFooter } from "../mobile/utils/footer.ts";

test("the footer is on every signed-in page and on no sign-in page", () => {
  const app = new URL("../mobile/app/", import.meta.url);
  for (const file of fs.readdirSync(app, { recursive: true }).map((name) => name.replaceAll("\\", "/"))) {
    if (!file.endsWith(".tsx") || file.endsWith("_layout.tsx")) continue;
    const segments = file.replace(".tsx", "").split("/");
    const hidden = ["(auth)", "auth", "index", "privacy", "terms"].includes(segments[0]);
    assert.equal(showsFooter(segments, true), !hidden, file);
    assert.equal(showsFooter(segments, false), false, file);
  }
  assert.equal(showsFooter([], true), false);
  for (const { name } of FOOTER_TABS) assert.ok(fs.existsSync(new URL(`(tabs)/${name}.tsx`, app)), name);
});

test("the last open tab is found under other pages", () => {
  const tabs = { name: "(tabs)", state: { index: 1, routes: [{ name: "discover" }, { name: "venues" }] } };
  const root = (...routes) => ({ index: 0, routes: [{ name: "__root", state: { routes } }] });
  assert.deepEqual(openTab(root(tabs, { name: "hubs/[id]" }, { name: "bookings/new" })), { inStack: true, active: "venues" });
  assert.deepEqual(openTab(root({ name: "(tabs)" }, { name: "match/[id]" })), { inStack: true, active: undefined });
  assert.deepEqual(openTab(root({ name: "hub/dashboard" })), { inStack: false });
  assert.deepEqual(openTab(undefined), { inStack: false });
});
