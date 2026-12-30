import { test } from "node:test";
import assert from "node:assert/strict";
import { isSocketOriginAllowed } from "../src/config/cors.js";

test("in production a live connection needs a listed website or the server's own address", () => {
  const { NODE_ENV, ALLOWED_ORIGINS } = process.env;
  process.env.NODE_ENV = "production";
  process.env.ALLOWED_ORIGINS = "https://web.example";
  try {
    const host = "api.example";
    assert.equal(isSocketOriginAllowed(undefined, host), true);
    assert.equal(isSocketOriginAllowed("https://web.example", host), true);
    // The Android app sends the server's own address.
    assert.equal(isSocketOriginAllowed("https://api.example", host), true);
    for (const origin of ["https://evil.example", "https://api.example.evil.example", "null", "not a url"])
      assert.equal(isSocketOriginAllowed(origin, host), false, origin);
    assert.equal(isSocketOriginAllowed("https://evil.example", undefined), false);
  } finally {
    process.env.NODE_ENV = NODE_ENV;
    if (ALLOWED_ORIGINS === undefined) delete process.env.ALLOWED_ORIGINS;
    else process.env.ALLOWED_ORIGINS = ALLOWED_ORIGINS;
  }
});
