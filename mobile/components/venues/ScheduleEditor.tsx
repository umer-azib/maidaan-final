import React, { useEffect, useState } from "react";
import { Text, View } from "../theme/Primitives";
import { FormInput } from "../ui/FormInput";
import { slotService, ScheduleConflictError } from "../../services/slotService";
import type { CourtSchedule, OpeningHours, ScheduleConflict, VenueSchedule } from "../../types/calendar";
import { addDays, dayLabel, slotTime, WEEKDAYS } from "../../utils/venueCalendar";
import { pakistanDate } from "../../types/booking";
import { Action, Busy, Card, Choices, Notice, styles } from "./VenueUI";

const REASONS: Record<ScheduleConflict["reason"], string> = {
  CLOSED_DATE: "on a closed date",
  CLOSED_DAY: "on a day you close every week",
  OUTSIDE_HOURS: "outside the new hours",
  SLOT_LENGTH: "does not match the new slot length",
};
const LENGTHS = ["60 min", "90 min", "120 min"];

/** Weekly hours, slot length, prices and closed dates for the venue the owner has selected. */
export function ScheduleEditor({ onSaved }: { onSaved: () => void }) {
  const [saved, setSaved] = useState<VenueSchedule | null>(null);
  const [draft, setDraft] = useState<VenueSchedule | null>(null);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [newDate, setNewDate] = useState("");
  const [newReason, setNewReason] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [conflicts, setConflicts] = useState<ScheduleConflict[]>([]);

  const show = (schedule: VenueSchedule) => {
    setSaved(schedule);
    setDraft(schedule);
    setPrices(Object.fromEntries(schedule.courts.map((court) => [court.id, court.price === null ? "" : String(court.price)])));
    setConflicts([]);
  };
  const reload = () => {
    setError(null);
    slotService.schedule().then(show).catch((e) => setError(e.message));
  };
  useEffect(reload, []);

  const setDay = (weekday: number, change: Partial<OpeningHours>) =>
    setDraft((d) => d && { ...d, hours: d.hours.map((day) => (day.weekday === weekday ? { ...day, ...change } : day)) });
  const setCourt = (id: string, change: Partial<CourtSchedule>) =>
    setDraft((d) => d && { ...d, courts: d.courts.map((court) => (court.id === id ? { ...court, ...change } : court)) });

  function addDate() {
    if (!draft) return;
    const date = newDate.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || date < draft.today) {
      setError("Enter a date from today onwards, such as " + addDays(draft.today, 7) + ".");
      return;
    }
    setError(null);
    setDraft({
      ...draft,
      closedDates: [...draft.closedDates.filter((item) => item.date !== date), { date, reason: newReason.trim() }].sort((a, b) => a.date.localeCompare(b.date)),
    });
    setNewDate("");
    setNewReason("");
  }

  async function save(confirm: boolean) {
    if (!draft) return;
    setBusy(true);
    setError(null);
    setMessage("");
    try {
      const courts = draft.courts.map((court) => ({ ...court, price: prices[court.id]?.trim() ? Number(prices[court.id]) : null }));
      const result = await slotService.saveSchedule({ hours: draft.hours, closedDates: draft.closedDates, courts }, confirm);
      show(result.schedule);
      setMessage(result.keptBookings ? `Saved. ${result.keptBookings} existing booking(s) stay valid.` : "Saved.");
      onSaved();
    } catch (e) {
      if (e instanceof ScheduleConflictError) setConflicts(e.conflicts);
      else setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!open)
    return (
      <Card heading="Opening hours and prices">
        <Text style={styles.text}>Slots are made from your weekly hours, so every future day is covered.</Text>
        <Notice error={error} />
        {message ? <Text style={styles.text}>{message}</Text> : null}
        <Action title="Edit hours, prices and closed dates" secondary onPress={() => { setMessage(""); setOpen(true); }} />
      </Card>
    );
  return (
    <Card heading="Opening hours and prices">
      {!draft && !error ? <Busy /> : null}
      {draft?.hours.map((day) => (
        <View key={day.weekday} style={styles.slotDivider}>
          <Choices label={WEEKDAYS[day.weekday]} options={["Open", "Closed"]} value={day.isOpen ? "Open" : "Closed"} onChange={(v) => setDay(day.weekday, { isOpen: v === "Open" })} />
          {day.isOpen ? (
            <View style={{ flexDirection: "row", gap: 12 }}>
              <View style={{ flex: 1 }}>
                <FormInput label="Opens" accessibilityLabel={`${WEEKDAYS[day.weekday]} opens`} placeholder="07:00" value={day.opens} onChangeText={(opens) => setDay(day.weekday, { opens })} />
              </View>
              <View style={{ flex: 1 }}>
                <FormInput label="Closes" accessibilityLabel={`${WEEKDAYS[day.weekday]} closes`} placeholder="23:00" value={day.closes} onChangeText={(closes) => setDay(day.weekday, { closes })} />
              </View>
            </View>
          ) : null}
        </View>
      ))}
      <Text style={styles.text}>Use 24-hour Pakistan time. For midnight closing, enter 24:00.</Text>

      {draft?.courts.map((court) => (
        <View key={court.id} style={styles.slotDivider}>
          <Text style={styles.heading}>{court.name}</Text>
          <Choices
            label="Slot length"
            options={LENGTHS.includes(`${court.slotMinutes} min`) ? LENGTHS : [...LENGTHS, `${court.slotMinutes} min`]}
            value={`${court.slotMinutes} min`}
            onChange={(v) => setCourt(court.id, { slotMinutes: parseInt(v, 10) })}
          />
          <FormInput
            label="Price per slot (PKR)"
            accessibilityLabel={`${court.name} price`}
            keyboardType="decimal-pad"
            placeholder="No price, no slots"
            value={prices[court.id] ?? ""}
            onChangeText={(value) => setPrices((p) => ({ ...p, [court.id]: value }))}
          />
        </View>
      ))}

      <View style={styles.slotDivider}>
        <Text style={styles.heading}>Closed dates</Text>
        {draft?.closedDates.map((item) => (
          <View key={item.date} style={styles.row}>
            <Text style={[styles.text, { flex: 1 }]}>{dayLabel(item.date)}{item.reason ? ` · ${item.reason}` : ""}</Text>
            <Action title={`Reopen ${item.date}`} secondary onPress={() => setDraft({ ...draft, closedDates: draft.closedDates.filter((d) => d.date !== item.date) })} />
          </View>
        ))}
        <FormInput label="Date to close (YYYY-MM-DD)" value={newDate} placeholder={draft ? addDays(draft.today, 7) : ""} onChangeText={setNewDate} />
        <FormInput label="Reason (optional)" value={newReason} placeholder="Eid holiday" onChangeText={setNewReason} />
        <Action title="Add closed date" secondary onPress={addDate} />
      </View>

      <Notice error={error} />
      {conflicts.length ? (
        <View accessibilityRole="alert" style={styles.slotDivider}>
          <Text style={styles.heading}>{conflicts.length} booking{conflicts.length === 1 ? "" : "s"} affected</Text>
          {conflicts.map((c) => (
            <Text key={c.bookingId} style={styles.text}>
              {c.customerName}, {c.courtName}, {pakistanDate(c.startsAt).split(",")[0]} at {slotTime(c.startsAt)}: {REASONS[c.reason]}
            </Text>
          ))}
          <Text style={styles.text}>These bookings stay valid. To end one, cancel it from your reservations.</Text>
          <Action title="Save and keep these bookings" disabled={busy} onPress={() => void save(true)} />
          <Action title="Go back" secondary disabled={busy} onPress={() => setConflicts([])} />
        </View>
      ) : draft ? (
        <Action title={busy ? "Saving…" : "Save schedule"} disabled={busy} onPress={() => void save(false)} />
      ) : (
        <Action title="Try again" secondary onPress={reload} />
      )}
      {message ? <Text style={styles.text}>{message}</Text> : null}
      <Action title="Close editor" secondary disabled={busy} onPress={() => { if (saved) show(saved); setOpen(false); }} />
    </Card>
  );
}
