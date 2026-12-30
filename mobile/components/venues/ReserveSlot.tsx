import React, { useState } from "react";
import { router } from "expo-router";
import { View } from "../theme/Primitives";
import { slotService } from "../../services/slotService";
import type { Venue } from "../../types/venue";
import { slotsTotal, type PickedSlots } from "../../utils/venueCalendar";
import { SlotSummary } from "./SlotSummary";
import { Action, Notice } from "./VenueUI";

interface Props {
  venue: Venue;
  picked: PickedSlots;
  onClose: () => void;
  /** The slots may have changed, so the calendar should reload. */
  onChanged: () => void;
}

/** Books the chosen hours, or takes them to the match form. Nothing is paid online. */
export function ReserveSlot({ venue, picked, onClose, onChanged }: Props) {
  const { court, slots } = picked;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const startsAt = slots.map((slot) => slot.startsAt);
  const total = slotsTotal(slots);

  async function book() {
    setBusy(true);
    setError(null);
    try {
      const { booking } = await slotService.reserve({ courtId: court.id, startsAt, total });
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
        courtId: court.id, startsAt: startsAt.join(), endsAt: slots[slots.length - 1].endsAt, price: String(total), sport: court.sport,
        venueName: venue.name, courtName: court.name, location: venue.location, area: venue.areaLabel ?? "",
      },
    });

  return (
    <View style={{ gap: 10 }}>
      <SlotSummary picked={picked} />
      <Notice error={error} />
      {error ? null : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <View style={{ flexGrow: 1 }}><Action title={busy ? "Booking…" : "Just book"} disabled={busy} onPress={() => void book()} /></View>
          <View style={{ flexGrow: 1 }}><Action title="Create a match" secondary disabled={busy} onPress={createMatch} /></View>
        </View>
      )}
      <Action title="Clear chosen slots" secondary disabled={busy} onPress={onClose} />
    </View>
  );
}
