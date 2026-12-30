/** The Android download link, or null while there is none. Only a full https address counts. */
export function androidAppUrl(value: string | undefined): string | null {
  try {
    const url = new URL((value ?? "").trim());
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}
