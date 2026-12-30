/** Whether the backup Google map can open. An installed Android app without a Google key would close instead. */
export function canUseGoogleMap(platform: string, inExpoGo: boolean, hasAndroidKey: boolean): boolean {
  return platform !== "android" || inExpoGo || hasAndroidKey;
}
