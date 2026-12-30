import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "../theme/Primitives";
import { COLORS } from "../../constants/theme";
import { slotService } from "../../services/slotService";
import { socketService } from "../../services/socketService";
import type { CalendarCourt, CalendarSlot, SlotState, VenueDay } from "../../types/calendar";
import {
  addDays, clockLabel, dayLabel, isNextDay, pakistanToday, pickSlot, rupees, slotTime, stateLabel, stateNow, type PickedSlots,
  shortTimes, findSlots,
} from "../../utils/venueCalendar";
import { MonthPicker } from "./MonthPicker";
import { Action, Notice, styles } from "./VenueUI";

interface Props {
  venueId: string;
  sport?: string;
  /** Opens the booking or the match in a slot. */
  onOpen?: (slot: CalendarSlot) => void;
  /** The chosen free hours. Without `onPick`, free slots cannot be chosen. */
  picked?: PickedSlots | null;
  onPick?: (picked: PickedSlots | null) => void;
  /** Leaves out every slot that cannot be booked. */
  onlyAvailable?: boolean;
  /** Changes when something else on the screen changed the slots. */
  reloadKey?: number;
  /** Opens on this day with these hours chosen, when they are still free. */
  initial?: { date: string; courtId: string; startsAt: string; hours: number };
}

const STATE_COLORS: Record<SlotState, string> = {
  AVAILABLE: "#22C55E",
  OPEN_MATCH: "#E85D26",
  MATCH_FULL: "#F59E0B",
  BOOKED: "#A0A5AD",
  PASSED: "#7A808A",
  CLOSED: "#7A808A",
};

/** Choose a day, then see every court's slots for that day. The server decides each slot's state. */
export function VenueCalendar({ venueId, sport = "All", onOpen, picked = null, onPick, onlyAvailable = false, reloadKey = 0, initial }: Props) {
  const [today, setToday] = useState(pakistanToday);
  const [date, setDate] = useState(initial && initial.date > today ? initial.date : today);
  const [day, setDay] = useState<VenueDay | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  const clockOffset = useRef(0);
  const latest = useRef(0);
  const lastDate = addDays(today, 60);
  const wanted = useRef(initial);

  const load = useCallback(async () => {
    const order = ++latest.current;
    try {
      const next = await slotService.day(venueId, date);
      if (order !== latest.current) return;
      clockOffset.current = Date.parse(next.serverNow) - Date.now();
      setNow(Date.parse(next.serverNow));
      setToday(next.today);
      setDay(next);
      setError(null);
      // Chosen once. After that the choice belongs to the person.
      const choice = wanted.current && next.date === wanted.current.date && !next.isOwner ? findSlots(next, wanted.current) : null;
      wanted.current = undefined;
      if (choice) onPick?.(choice);
    } catch (e) {
      if (order === latest.current) setError((e as Error).message);
    }
    // onPick is only used for the first load.
  }, [venueId, date]);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);
  const shown = day?.date === date ? day : null;
  useEffect(
    () =>
      socketService.onSlotsChange((change) => {
        const showsMatch = change?.matchId && shown?.courts.some((c) => c.slots.some((s) => s.matchId === change.matchId));
        if (!change || change.venueId === venueId || showsMatch) void load();
      }),
    [venueId, load, shown],
  );
  useEffect(() => {
    const timer = setInterval(() => {
      const time = Date.now() + clockOffset.current;
      setNow(time);
      // After midnight, move on from a day that is over.
      const current = pakistanToday(time);
      setToday(current);
      setDate((chosen) => (chosen < current ? current : chosen));
    }, 15_000);
    return () => clearInterval(timer);
  }, []);

  const courts = shown?.courts.filter((court) => sport === "All" || court.sport === sport) ?? [];
  return (
    <View style={styles.card}>
      <MonthPicker value={date} today={today} lastDate={lastDate} onChange={setDate} />

      <Text accessibilityRole="header" style={[styles.heading, { marginTop: 8 }]}>{dayLabel(date)}</Text>
      {shown?.isOpen && shown.opens && shown.closes ? (
        <Text style={styles.text}>Open {clockLabel(shown.opens)} to {clockLabel(shown.closes)}{isNextDay(shown.opens, shown.closes) ? " the next day" : ""}, Pakistan time</Text>
      ) : shown ? (
        <Text style={styles.text}>
          {shown.closedReason === null
            ? `Closed on ${dayLabel(date).split(" ")[0]}s.`
            : `Closed on this date${shown.closedReason ? `: ${shown.closedReason}` : "."}`}
        </Text>
      ) : null}
      <Notice error={error} />
      {error ? <Action title="Try again" secondary onPress={() => void load()} /> : null}
      {!shown && !error ? <ActivityIndicator color={COLORS.brandPrimary} accessibilityLabel="Loading slots" /> : null}
      {shown && !courts.length ? <Text style={styles.text}>No courts for this sport.</Text> : null}
      {courts.map((court) => {
        const slots = onlyAvailable ? court.slots.filter((slot) => stateNow(slot, now) === "AVAILABLE") : court.slots;
        return (
        <View key={court.id} style={{ gap: 8 }}>
          <Text style={[styles.text, { fontWeight: "700" }]}>
            {court.areaName ? `${court.areaName} · ` : ""}{court.name} · {court.sport}{court.price == null ? "" : ` · ${rupees(court.price)} an hour`}
          </Text>
          <View style={ui.slots}>
            {slots.map((slot) => (
              <SlotBox
                key={slot.startsAt}
                court={court}
                slot={slot}
                state={stateNow(slot, now)}
                isOwner={shown!.isOwner}
                isPicked={picked?.court.id === court.id && picked.slots.some((item) => item.startsAt === slot.startsAt)}
                onPress={() => (slot.matchId || slot.bookingId ? onOpen?.(slot) : onPick?.(pickSlot(picked, court, slot)))}
              />
            ))}
          </View>
          {!slots.length ? (
            <Text style={styles.text}>
              {!court.hasPrice && shown!.isOwner ? "Set a price for this court to offer slots." : onlyAvailable ? "No free slots on this day. Try another day." : "No slots on this day."}
            </Text>
          ) : null}
        </View>
        );
      })}
    </View>
  );
}

function SlotBox({ court, slot, state, isOwner, isPicked, onPress }: {
  court: CalendarCourt; slot: CalendarSlot; state: SlotState; isOwner: boolean; isPicked: boolean; onPress: () => void;
}) {
  const label = slot.isMine && state === "BOOKED" ? "Booked by you" : stateLabel(state, slot.spotsLeft);
  // Players open free slots, matches and their own booking. Owners open bookings and matches.
  const canOpen = state !== "PASSED" && state !== "CLOSED" && (Boolean(slot.matchId || slot.bookingId) || (state === "AVAILABLE" && !isOwner));
  const time = `${slotTime(slot.startsAt)} to ${slotTime(slot.endsAt)}`;
  const price = rupees(slot.price);
  return (
    <Pressable
      onPress={onPress}
      disabled={!canOpen}
      accessibilityRole="button"
      accessibilityState={{ disabled: !canOpen, selected: isPicked }}
      accessibilityLabel={`${court.name}, ${time}${slot.nextDay ? " after midnight" : ""}, ${price}, ${label}`}
      style={[ui.slot, { borderColor: isPicked ? COLORS.brandPrimary : `${STATE_COLORS[state]}66` }, isPicked && { borderWidth: 2 }, (state === "PASSED" || state === "CLOSED") && { opacity: 0.6 }]}
    >
      <Text style={{ color: COLORS.textPrimary, fontSize: 13, fontWeight: "800" }}>{shortTimes(slot.startsAt, slot.endsAt)}</Text>
      {slot.nextDay ? <Text style={{ color: COLORS.textSecondary, fontSize: 11 }}>After midnight, {dayLabel(pakistanToday(Date.parse(slot.startsAt))).split(" ").slice(0, 2).join(" ")}</Text> : null}
      <Text style={{ color: "#D4D7DC", fontSize: 12 }}>{price}</Text>
      <Text style={{ color: STATE_COLORS[state], fontSize: 12, fontWeight: "700" }}>{isPicked ? "Chosen" : label}</Text>
      {isOwner && slot.customerName ? <Text numberOfLines={1} style={{ color: "#D4D7DC", fontSize: 11 }}>{slot.customerName}</Text> : null}
    </Pressable>
  );
}

const ui = StyleSheet.create({
  slots: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  slot: { flexGrow: 1, flexBasis: 128, maxWidth: 240, padding: 12, gap: 3, borderRadius: 14, borderWidth: 1, backgroundColor: "rgba(20,21,24,.6)" },
});
