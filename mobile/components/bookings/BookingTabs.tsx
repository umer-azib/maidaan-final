import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { Pressable, Text, View } from "../theme/Primitives";
import { bookingService } from "../../services/bookingService";
import { socketService } from "../../services/socketService";
import { venueService, type OwnedVenue } from "../../services/venueService";
import { bookingStatus, bookingTab, pkr, type BookingListItem, type BookingTab } from "../../types/booking";
import type { PlayingSpace } from "../../types/venue";
import { addDays, dayLabel, hoursLabel, pakistanToday, slotTime } from "../../utils/venueCalendar";
import { DatePopup } from "../ui/DatePopup";
import { SelectField } from "../ui/SelectField";
import { Action, Busy, Card, Notice, styles } from "../venues/VenueUI";

const TABS: { id: BookingTab; title: string; empty: string }[] = [
  { id: "new", title: "New", empty: "No upcoming bookings." },
  { id: "progress", title: "In progress", empty: "Nothing is being played right now." },
  { id: "history", title: "History", empty: "No completed or cancelled bookings." },
];

/** New, In progress and History, for the person who booked or for the venue owner. */
export function BookingTabs({ scope }: { scope: "customer" | "owner" }) {
  const isOwner = scope === "owner";
  const [tab, setTab] = useState<BookingTab>("new");
  const [filter, setFilter] = useState<{ venueId?: string; courtId?: string; date?: string }>({});
  const [rows, setRows] = useState<BookingListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const order = ++latest.current;
    try {
      const found = await bookingService.tab(scope, tab, filter);
      if (order !== latest.current) return;
      setRows(found);
      setNow(Date.now());
      setError(null);
    } catch (e) {
      if (order === latest.current) setError((e as Error).message);
    }
  }, [scope, tab, filter]);
  useFocusEffect(useCallback(() => void load(), [load]));
  useEffect(() => socketService.onInboxChange(() => void load()), [load]);
  // A booking that starts or ends while the page is open moves to its next tab.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(timer);
  }, []);
  const shown = useMemo(() => rows?.filter((booking) => bookingTab(booking, now) === tab), [rows, now, tab]);
  const moved = (rows?.length ?? 0) - (shown?.length ?? 0);
  useEffect(() => {
    if (moved) void load();
  }, [moved, load]);

  return (
    <>
      <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: 6 }}>
        {TABS.map(({ id, title }) => (
          <Pressable
            key={id}
            accessibilityRole="tab"
            accessibilityState={{ selected: id === tab }}
            onPress={() => {
              if (id === tab) return;
              setRows(null);
              setTab(id);
            }}
            style={[styles.button, id !== tab && styles.secondary, { flex: 1, minHeight: 44, paddingHorizontal: 4, paddingVertical: 8 }]}
          >
            <Text numberOfLines={1} style={[styles.buttonText, { fontSize: 12, letterSpacing: 0 }]}>{title}</Text>
          </Pressable>
        ))}
      </View>
      {isOwner ? <OwnerFilters filter={filter} onChange={setFilter} /> : null}
      <Notice error={error} />
      {error ? <Action title="Try again" secondary onPress={() => void load()} /> : null}
      {!shown && !error ? <Busy /> : null}
      {shown && !shown.length && !error ? <Text style={styles.text}>{TABS.find((item) => item.id === tab)!.empty}</Text> : null}
      {shown?.map((booking) => (
        <Card key={booking.id}>
          <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
            <Text style={[styles.heading, { flex: 1 }]}>{booking.venue_name}</Text>
            <Text style={styles.label}>{bookingStatus(booking, now)}</Text>
          </View>
          <Line label="Court" value={`${booking.courtName} · ${booking.sport}`} />
          <Line label="Date" value={dayLabel(pakistanToday(Date.parse(booking.starts_at)))} />
          <Line label="Time" value={`${slotTime(booking.starts_at)} to ${slotTime(booking.ends_at)} · ${hoursLabel(booking.hours)}`} />
          <Line label="Total" value={`${pkr(booking.total_minor)}${booking.provider === "venue" ? " · Pay at venue" : ""}`} />
          <Line label="Match" value={booking.match ? `${booking.match.title}${booking.match.status === "CANCELLED" ? " (cancelled)" : ""}` : "No match"} />
          <View style={styles.row}>
            <Action title="View booking" secondary onPress={() => router.push(`/bookings/${booking.id}`)} />
            {booking.match ? <Action title="View match" secondary onPress={() => router.push(`/match/${booking.match!.id}`)} /> : null}
          </View>
        </Card>
      ))}
    </>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      <Text style={[styles.text, { width: 52, color: "#A0A5AD" }]}>{label}</Text>
      <Text style={[styles.text, { flex: 1 }]}>{value}</Text>
    </View>
  );
}

function OwnerFilters({ filter, onChange }: { filter: { venueId?: string; courtId?: string; date?: string }; onChange: (filter: { venueId?: string; courtId?: string; date?: string }) => void }) {
  const [venues, setVenues] = useState<OwnedVenue[]>([]);
  const [courts, setCourts] = useState<PlayingSpace[]>([]);
  const [pickingDate, setPickingDate] = useState(false);
  const today = pakistanToday();
  useEffect(() => {
    venueService.mine().then(setVenues).catch(() => {});
  }, []);
  useEffect(() => {
    let active = true;
    setCourts([]);
    if (filter.venueId) venueService.courtsOf(filter.venueId).then((found) => active && setCourts(found)).catch(() => {});
    return () => {
      active = false;
    };
  }, [filter.venueId]);
  return (
    <Card heading="Filter">
      <SelectField
        label="Venue"
        value={filter.venueId ?? ""}
        options={[{ value: "", title: "All venues" }, ...venues.map((venue) => ({ value: venue.id, title: venue.name }))]}
        onChange={(id) => onChange({ ...filter, venueId: id || undefined, courtId: undefined })}
      />
      {courts.length ? (
        <SelectField
          label="Court"
          value={filter.courtId ?? ""}
          options={[{ value: "", title: "All courts" }, ...courts.map((court) => ({ value: court.id, title: court.name }))]}
          onChange={(id) => onChange({ ...filter, courtId: id || undefined })}
        />
      ) : null}
      <Text style={styles.label}>Date</Text>
      <View style={styles.row}>
        <Action title={filter.date ? dayLabel(filter.date) : "Pick a date"} secondary onPress={() => setPickingDate(true)} />
        {filter.date ? <Action title="Any date" secondary onPress={() => onChange({ ...filter, date: undefined })} /> : null}
      </View>
      {pickingDate ? (
        <DatePopup value={filter.date ?? null} today={today} firstDate={addDays(today, -365)} lastDate={addDays(today, 61)} onClose={() => setPickingDate(false)} onChoose={(date) => onChange({ ...filter, date })} />
      ) : null}
    </Card>
  );
}
