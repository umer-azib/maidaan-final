import React from "react";
import { ScrollView, Text, View } from "../theme/Primitives";
import { dayLabel, hoursLabel, pakistanToday, rupees, slotsTotal, slotTime, type PickedSlots } from "../../utils/venueCalendar";
import { styles } from "./VenueUI";

/** The chosen hours with each price, the length and the total. */
export function SlotSummary({ picked: { court, slots } }: { picked: PickedSlots }) {
  const first = slots[0];
  const last = slots[slots.length - 1];
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.heading}>{court.name}</Text>
      <Text style={styles.text}>
        {dayLabel(pakistanToday(Date.parse(first.startsAt)))}, {slotTime(first.startsAt)} to {slotTime(last.endsAt)}
      </Text>
      <ScrollView nestedScrollEnabled style={{ maxHeight: 84, flexGrow: 0 }}>
        {slots.map((slot) => (
          <View key={slot.startsAt} style={{ flexDirection: "row", gap: 8 }}>
            <Text style={[styles.text, { flex: 1 }]}>{slotTime(slot.startsAt)} to {slotTime(slot.endsAt)}</Text>
            <Text style={styles.text}>{rupees(slot.price)}</Text>
          </View>
        ))}
      </ScrollView>
      <Text style={[styles.text, { fontWeight: "800" }]}>
        {hoursLabel(slots.length)} · Total {rupees(slotsTotal(slots))} · Pay at venue
      </Text>
    </View>
  );
}
