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
