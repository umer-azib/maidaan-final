import React from "react";
import { useLocalSearchParams } from "expo-router";
import { Text } from "../../components/theme/Primitives";
import { BookingTabs } from "../../components/bookings/BookingTabs";
import { RefundList } from "../../components/bookings/RefundList";
import { Page, styles } from "../../components/venues/VenueUI";
import { useAuthStore } from "../../store/useAuthStore";

export default function Bookings() {
  const { scope } = useLocalSearchParams<{ scope?: string }>();
  const roles = useAuthStore((state) => state.roles);
  const view = scope === "owner" || scope === "refunds" ? scope : "customer";
  const title = { owner: "Venue bookings", refunds: "Booking refunds", customer: "My bookings" }[view];
  if ((view === "owner" && !roles.includes("HUB_OWNER")) || (view === "refunds" && !roles.includes("ADMIN")))
    return (
      <Page title={title}>
        <Text style={styles.text}>This page needs {view === "owner" ? "hub owner" : "admin"} access.</Text>
      </Page>
    );
  return <Page title={title}>{view === "refunds" ? <RefundList /> : <BookingTabs key={view} scope={view} />}</Page>;
}
