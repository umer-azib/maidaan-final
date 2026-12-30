import React from "react";
import { Redirect, useLocalSearchParams } from "expo-router";

/** Older links and approval notifications open the last step of the venue setup. */
export default function HubVerification() {
  const { venueId } = useLocalSearchParams<{ venueId?: string }>();
  return <Redirect href={{ pathname: "/hub/profile", params: { step: "REVIEW", ...(venueId ? { venueId } : {}) } }} />;
}
