import React, { useState } from "react";
import { router } from "expo-router";
import { Text } from "../../components/theme/Primitives";
import { VenueCalendar } from "../../components/venues/VenueCalendar";
import { VenueSwitcher } from "../../components/venues/VenueSwitcher";
import { Action, Page, styles } from "../../components/venues/VenueUI";
import { useAuthStore } from "../../store/useAuthStore";
import { useVenueStore } from "../../store/useVenueStore";

/** The owner's calendar: every court's slots, bookings and matches for one day. */
export default function VenueDayScreen() {
  const allowed = useAuthStore((state) => state.roles.includes("HUB_OWNER"));
  const userId = useAuthStore((state) => state.currentUser?.id);
  const selected = useVenueStore((state) => state.selected);
  const [reload, setReload] = useState(0);
  const venueId = selected && selected.userId === userId ? selected.venueId : userId;
  const edit = (step: string) => router.push({ pathname: "/hub/profile", params: { step } });
  if (!allowed || !venueId)
    return (
      <Page title="Venue calendar">
        <Text style={styles.text}>A hub owner account is required.</Text>
      </Page>
    );
  return (
    <Page title="Venue calendar">
      <VenueSwitcher onChange={() => setReload((n) => n + 1)} />
      <Text style={styles.text}>Tap a booking or a match to open it. All times are Pakistan time.</Text>
      <VenueCalendar
        key={venueId}
        venueId={venueId}
        reloadKey={reload}
        onOpen={(slot) => router.push((slot.bookingId ? `/bookings/${slot.bookingId}` : `/match/${slot.matchId}`) as never)}
      />
      <Action title="Edit courts and prices" secondary onPress={() => edit("COURTS")} />
      <Action title="Edit opening hours" secondary onPress={() => edit("HOURS")} />
    </Page>
  );
}
