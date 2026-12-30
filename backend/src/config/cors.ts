import { isProduction } from "./runtime.js";

/** Native apps have no Origin header. Browser origins require an exact allowlist in production. */
export function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin || !isProduction()) return true;
  return (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean)
    .includes(origin);
}
/**
 * Live connections. Android sends the server's own address as Origin, so that is allowed as well as the
 * listed websites. A web page on another site cannot fake either header.
 */
export function isSocketOriginAllowed(origin: string | undefined, host: string | undefined): boolean {
  if (isOriginAllowed(origin)) return true;
  try {
    return !!host && new URL(origin!).host === host.toLowerCase();
  } catch {
    return false;
  }
}
/** Sites that may embed the public map page: the app itself in production, any local address in development. */
export function mapFrameAncestors(): string {
  if (!isProduction()) return "*";
  const origins = (process.env.ALLOWED_ORIGINS || "").split(",").map((x) => x.trim()).filter(Boolean);
  return ["'self'", ...origins].join(" ");
}
export const corsOrigin = (
  origin: string | undefined,
  callback: (err: Error | null, allow?: boolean) => void,
) => callback(null, isOriginAllowed(origin));
