import { Redirect } from "expo-router";

/** The team page was removed. Old links and bookmarks open Captain Desk. */
export default function OldTeamLink() {
  return <Redirect href="/captain/dashboard" />;
}
