import type { Role } from "../types";

export interface DrawerLink {
  title: string;
  icon: string;
  /** Help has no page of its own: it opens the app guide. */
  href: string | null;
  count?: "requests" | "notifications";
}
export interface DrawerGroup {
  title: string;
  links: DrawerLink[];
}

const PLAYER: DrawerGroup = {
  title: "Playing",
  links: [
    { title: "My Matches", icon: "trophy-outline", href: "/matches" },
    { title: "My Bookings", icon: "calendar-outline", href: "/bookings" },
  ],
};
const CAPTAIN: DrawerGroup = {
  title: "Captain",
  links: [
    { title: "Captain Desk", icon: "clipboard-outline", href: "/captain/dashboard" },
    { title: "Matches I Manage", icon: "list-outline", href: "/matches?scope=captain" },
    { title: "Join Requests", icon: "person-add-outline", href: "/captain/join-requests", count: "requests" },
    { title: "My Team", icon: "people-outline", href: "/captain/team" },
  ],
};
const OWNER: DrawerGroup = {
  title: "Venue owner",
  links: [
    { title: "My Venues", icon: "business-outline", href: "/hub/dashboard" },
    { title: "Venue Bookings", icon: "reader-outline", href: "/bookings?scope=owner" },
  ],
};
const ADMIN: DrawerGroup = {
  title: "Admin",
  links: [
    { title: "Admin Center", icon: "shield-checkmark-outline", href: "/admin/dashboard" },
    { title: "Accounts", icon: "people-circle-outline", href: "/admin/accounts" },
    { title: "Venue Approvals", icon: "checkmark-done-outline", href: "/admin/hub-verification" },
    { title: "Reports", icon: "flag-outline", href: "/admin/report-review" },
    { title: "Support Inbox", icon: "chatbox-ellipses-outline", href: "/admin/support" },
    { title: "Booking Refunds", icon: "cash-outline", href: "/bookings?scope=refunds" },
  ],
};

/** The menu for these roles. Each group is listed once, however many roles share it. Log out is added by the drawer. */
export function drawerGroups(roles: readonly Role[]): DrawerGroup[] {
  const plays = roles.includes("PLAYER") || roles.includes("TEAM_CAPTAIN");
  const owns = roles.includes("HUB_OWNER");
  const account: DrawerLink[] = [
    { title: "Notifications", icon: "notifications-outline", href: "/notifications", count: "notifications" },
    // The player form holds the photo, name and phone. An owner without it edits the venue's details.
    ...(plays || owns ? [
      { title: "Edit Profile", icon: "create-outline", href: plays ? "/onboarding/player-setup" : "/hub/profile?step=DETAILS" },
      { title: "Help", icon: "help-circle-outline", href: null },
    ] : []),
  ];
  return [
    ...(plays ? [PLAYER] : []),
    ...(roles.includes("TEAM_CAPTAIN") ? [CAPTAIN] : []),
    ...(owns ? [OWNER] : []),
    ...(roles.includes("ADMIN") ? [ADMIN] : []),
    { title: "Account", links: account },
  ];
}

const ROLE_NAMES: Record<Role, string> = { PLAYER: "Player", TEAM_CAPTAIN: "Captain", HUB_OWNER: "Venue owner", ADMIN: "Admin" };
export const roleNames = (roles: readonly Role[]): string => [...new Set(roles)].map((role) => ROLE_NAMES[role]).join(" · ");
