export const FOOTER_TABS = [
  { name: "discover", title: "Discover", icon: "compass" },
  { name: "venues", title: "Venues", icon: "business" },
  { name: "coach", title: "AI Coach", icon: "fitness" },
  { name: "chat", title: "Chat", icon: "chatbubbles" },
  { name: "profile", title: "Profile", icon: "person" },
] as const;

export interface NavState {
  index?: number;
  routes: { name: string; state?: NavState }[];
}

/** Sign-in, first set-up, the start screen and the public Privacy Policy and Terms have no footer and need no login. */
export function showsFooter(segments: string[], ready: boolean): boolean {
  return ready && segments.length > 0 && !["(auth)", "auth", "index", "privacy", "terms"].includes(segments[0]);
}

/** Finds the tabs under the open pages, and which tab was open last. */
export function openTab(state?: NavState): { inStack: boolean; active?: string } {
  for (const route of [...(state?.routes ?? [])].reverse()) {
    if (route.name === "(tabs)") return { inStack: true, active: route.state?.routes[route.state.index ?? 0]?.name };
    const inner = openTab(route.state);
    if (inner.inStack) return inner;
  }
  return { inStack: false };
}
