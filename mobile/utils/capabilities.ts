import type { AppMode, OnboardingStatus, Role } from "../types";

/** Presentation requires both a server-granted capability and the chosen mode. */
export function isActiveCapability(
  roles: readonly Role[],
  activeMode: AppMode,
  role: Role,
): boolean {
  return roles.includes(role) && activeMode === role;
}

/** The mode an account opens in: its main role, such as captain or venue owner. */
export function defaultMode(roles: readonly Role[], mainRole?: Role, done?: OnboardingStatus): AppMode {
  const main = resolveActiveMode(roles, mainRole ?? "PLAYER");
  if (!done) return main;
  const ready: Partial<Record<Role, boolean>> = { ADMIN: true, PLAYER: done.player, TEAM_CAPTAIN: done.captain, HUB_OWNER: done.hubOwner };
  if (ready[main]) return main;
  // Someone who only set up as a captain or venue owner opens there, not in the player setup they skipped.
  return (["HUB_OWNER", "TEAM_CAPTAIN", "PLAYER"] as const).find((role) => roles.includes(role) && ready[role]) ?? main;
}

export function resolveActiveMode(
  roles: readonly Role[],
  requested: AppMode,
): AppMode {
  return roles.includes(requested)
    ? requested
    : roles.includes("PLAYER")
      ? "PLAYER"
      : roles[0] || "PLAYER";
}
