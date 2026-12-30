import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { createRequire } from "node:module";
import ts from "typescript";

const json = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const app = json("mobile/app.json").expo;
const eas = json("mobile/eas.json");

test("the Android app uses its own package name and only the permissions it needs", () => {
  assert.equal(app.name, "Maidaan");
  assert.equal(app.android.package, "com.umerazib.maidaan");
  assert.ok(Number.isInteger(app.android.versionCode));
  assert.deepEqual(app.android.permissions, ["android.permission.RECORD_AUDIO"]);
  for (const name of ["CAMERA", "SYSTEM_ALERT_WINDOW"])
    assert.ok(app.android.blockedPermissions.includes("android.permission." + name));
  for (const file of [app.icon, app.android.adaptiveIcon.foregroundImage, app.android.adaptiveIcon.monochromeImage])
    assert.ok(fs.existsSync("mobile/" + file), file);
});

test("the preview profile makes a standalone APK, and no profile carries a local address", () => {
  const { preview, production } = eas.build;
  assert.equal(preview.android.buildType, "apk");
  assert.equal(preview.developmentClient, false);
  assert.equal(preview.environment, "preview");
  for (const profile of [preview, production]) {
    assert.equal(profile.env.EXPO_PUBLIC_APP_DATA_MODE, "production");
    // A free Render server can need about a minute to wake up.
    assert.ok(Number(profile.env.EXPO_PUBLIC_API_TIMEOUT_MS) >= 60000);
  }
  assert.doesNotMatch(JSON.stringify(eas), /localhost|127\.0\.0\.1|192\.168\./);
  // This hook stops a cloud build whose backend address is missing or local.
  assert.match(json("mobile/package.json").scripts["eas-build-post-install"], /check-cloud-env\.mjs --eas/);
});

test("the previous owner's Expo project is not used", () => {
  assert.notEqual(app.extra.eas?.projectId, "3bddca7f-cf13-40a3-b1b1-83e6081d84fb");
});

test("the app knows whether a Google map key was built in", () => {
  const configure = createRequire(import.meta.url)("../mobile/app.config.js");
  const before = process.env.GOOGLE_MAPS_ANDROID_KEY;
  try {
    delete process.env.GOOGLE_MAPS_ANDROID_KEY;
    assert.equal(configure({ config: app }).extra.hasGoogleMapsAndroidKey, false);
    process.env.GOOGLE_MAPS_ANDROID_KEY = "test";
    assert.equal(configure({ config: app }).extra.hasGoogleMapsAndroidKey, true);
  } finally {
    if (before === undefined) delete process.env.GOOGLE_MAPS_ANDROID_KEY;
    else process.env.GOOGLE_MAPS_ANDROID_KEY = before;
  }
});

test("the backup Google map never opens in an installed app without a key", () => {
  const { outputText } = ts.transpileModule(fs.readFileSync("mobile/utils/googleMap.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports });
  assert.equal(exports.canUseGoogleMap("android", false, false), false);
  assert.equal(exports.canUseGoogleMap("android", false, true), true);
  assert.equal(exports.canUseGoogleMap("android", true, false), true);
  assert.equal(exports.canUseGoogleMap("web", false, false), true);
});
