import React, { useEffect, useState } from "react";
import { Text, View } from "../theme/Primitives";
import { DatePopup } from "../ui/DatePopup";
import { FormInput } from "../ui/FormInput";
import { slotService, ScheduleConflictError } from "../../services/slotService";
import { useUnsavedForm } from "../../store/useUnsavedStore";
import type { ScheduleConflict, VenueSchedule } from "../../types/calendar";
import { addDays, dayLabel, slotTime } from "../../utils/venueCalendar";
import { pakistanDate } from "../../types/booking";
import { HoursEditor } from "./HoursEditor";
import { Action, Busy, Card, Choices, Notice, styles } from "./VenueUI";

const REASONS: Record<ScheduleConflict["reason"], string> = {
  CLOSED_DATE: "on a closed date",
  CLOSED_DAY: "on a day you close every week",
  OUTSIDE_HOURS: "outside the new hours",
};

/** Weekly hours, courts with their own hours, and closed dates of the selected venue. */
export function ScheduleEditor({ onSaved }: { onSaved: () => void }) {
  const [saved, setSaved] = useState<VenueSchedule | null>(null);
  const [draft, setDraft] = useState<VenueSchedule | null>(null);
  const [pickingDate, setPickingDate] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [conflicts, setConflicts] = useState<ScheduleConflict[]>([]);
  useUnsavedForm(JSON.stringify(saved) !== JSON.stringify(draft));

  const show = (schedule: VenueSchedule) => {
    setSaved(schedule);
    setDraft(schedule);
    setConflicts([]);
  };
  const reload = () => {
    setError(null);
    slotService.schedule().then(show).catch((e) => setError(e.message));
  };
  useEffect(reload, []);

  async function save(confirm: boolean) {
    if (!draft) return;
    setBusy(true);
    setError(null);
    setMessage("");
    try {
      const courts = draft.courts.map(({ id, hours }) => ({ id, hours }));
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

  if (!draft)
    return (
      <Card heading="Opening hours">
        {error ? <Notice error={error} /> : <Busy />}
        {error ? <Action title="Try again" secondary onPress={reload} /> : null}
      </Card>
    );
  return (
    <>
      <Card heading="Opening hours">
        <Text style={styles.text}>Pakistan time. Players book one-hour slots inside these hours. A closing time before the opening time means the next day.</Text>
        <HoursEditor hours={draft.hours} onChange={(hours) => setDraft({ ...draft, hours })} />
      </Card>
      {draft.courts.length ? (
        <Card heading="Courts with different hours">
          <Text style={styles.text}>Courts follow the venue's hours unless you give them their own.</Text>
          {draft.courts.map((court) => {
            const setHours = (hours: typeof court.hours) =>
              setDraft({ ...draft, courts: draft.courts.map((item) => (item.id === court.id ? { ...item, hours } : item)) });
            return (
              <View key={court.id} style={styles.slotDivider}>
                <Choices
                  label={court.name}
                  accessibilityPrefix={court.name}
                  options={["Same as venue", "Own hours"]}
                  value={court.hours ? "Own hours" : "Same as venue"}
                  onChange={(v) => setHours(v === "Own hours" ? (court.hours ?? draft.hours) : null)}
                />
                {court.hours ? <HoursEditor owner={court.name} hours={court.hours} onChange={setHours} /> : null}
              </View>
            );
          })}
        </Card>
      ) : null}
      <Card heading="Closed dates">
        {draft.closedDates.length ? null : <Text style={styles.text}>No closed dates.</Text>}
        {draft.closedDates.map((item) => (
          <View key={item.date} style={styles.row}>
            <Text style={[styles.text, { flex: 1 }]}>{dayLabel(item.date)}{item.reason ? ` · ${item.reason}` : ""}</Text>
            <Action title={`Reopen ${dayLabel(item.date).split(" ").slice(1).join(" ")}`} secondary onPress={() => setDraft({ ...draft, closedDates: draft.closedDates.filter((d) => d.date !== item.date) })} />
          </View>
        ))}
        <FormInput label="Reason (optional)" value={reason} placeholder="Eid holiday" onChangeText={setReason} />
        <Action title="Add a closed date" secondary onPress={() => setPickingDate(true)} />
      </Card>
      {pickingDate ? (
        <DatePopup
          value={null}
          today={draft.today}
          lastDate={addDays(draft.today, 365)}
          onClose={() => setPickingDate(false)}
          onChoose={(date) => {
            setDraft({ ...draft, closedDates: [...draft.closedDates.filter((item) => item.date !== date), { date, reason: reason.trim() }].sort((a, b) => a.date.localeCompare(b.date)) });
            setReason("");
          }}
        />
      ) : null}
      <Notice error={error} />
      {conflicts.length ? (
        <Card heading={`${conflicts.length} booking${conflicts.length === 1 ? "" : "s"} affected`}>
          {conflicts.map((c) => (
            <Text key={c.bookingId} style={styles.text}>
              {c.customerName}, {c.courtName}, {pakistanDate(c.startsAt).split(",")[0]} at {slotTime(c.startsAt)}: {REASONS[c.reason]}
            </Text>
          ))}
          <Text style={styles.text}>These bookings stay valid. To end one, cancel it from your bookings.</Text>
          <Action title="Save and keep these bookings" disabled={busy} onPress={() => void save(true)} />
          <Action title="Go back" secondary disabled={busy} onPress={() => setConflicts([])} />
        </Card>
      ) : (
        <Action title={busy ? "Saving…" : "Save opening hours"} disabled={busy} onPress={() => void save(false)} />
      )}
      {message ? <Text accessibilityLiveRegion="polite" style={styles.text}>{message}</Text> : null}
    </>
  );
}
