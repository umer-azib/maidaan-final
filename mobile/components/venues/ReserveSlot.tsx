import React, { useState } from "react";
import { router } from "expo-router";
import { Text, View } from "../theme/Primitives";
import { slotService } from "../../services/slotService";
import type { Venue } from "../../types/venue";
import { dayLabel, pakistanToday, slotTime } from "../../utils/venueCalendar";
import { Action, Notice, styles } from "./VenueUI";
import type { PickedSlot } from "./VenueCalendar";

interface Props {
  venue: Venue;
  picked: PickedSlot;
  onClose: () => void;
  /** The slots may have changed, so the calendar should reload. */
  onChanged: () => void;
}

/** Books the chosen slot, or takes it to the match form. Nothing is paid online. */
export function ReserveSlot({ venue, picked: { court, slot }, onClose, onChanged }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function book() {
    setBusy(true);
    setError(null);
    try {
      const { booking } = await slotService.reserve({ courtId: court.id, startsAt: slot.startsAt, price: slot.price });
      onClose();
      router.push(`/bookings/${booking.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      onChanged();
    }
  }
  const createMatch = () =>
    router.push({
      pathname: "/captain/create-match",
      params: {
        courtId: court.id, startsAt: slot.startsAt, endsAt: slot.endsAt, price: String(slot.price), sport: court.sport,
        venueName: venue.name, courtName: court.name, location: venue.location, area: venue.areaLabel ?? "",
      },
    });

  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.heading}>{court.name}, Rs. {slot.price.toLocaleString("en-PK")}</Text>
      <Text style={styles.text}>
        {dayLabel(pakistanToday(Date.parse(slot.startsAt)))}, {slotTime(slot.startsAt)} to {slotTime(slot.endsAt)}. Pay at venue.
      </Text>
      <Notice error={error} />
      {error ? null : (
        <>
          <Action title={busy ? "Booking…" : "Just book"} disabled={busy} onPress={() => void book()} />
          <Action title="Create a match for this slot" secondary disabled={busy} onPress={createMatch} />
        </>
      )}
      <Action title="Choose another slot" secondary disabled={busy} onPress={onClose} />
    </View>
  );
}
