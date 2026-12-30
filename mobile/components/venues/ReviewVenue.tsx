import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "../theme/Primitives";
import { adminService, type ReviewDecision, type VenueReview } from "../../services/adminService";
import type { OpeningHours } from "../../types/calendar";
import { fullDate } from "../../utils/pakistanTime";
import { useCities } from "../../services/locationService";
import { pinIsOutside } from "../../utils/areas";
import { realPhone } from "../../utils/realPhone";
import { clockLabel, dayLabel, isNextDay, rupees, WEEKDAYS } from "../../utils/venueCalendar";
import VenueMap from "../locations/VenueMap";
import { FormInput } from "../ui/FormInput";
import { ApprovalBadge } from "./ApprovalBadge";
import { DemoNote } from "./DemoNote";
import { Action, Busy, Card, Choices, Gallery, Notice, styles } from "./VenueUI";

const DECISIONS = { Approve: "APPROVED", "Ask for changes": "CHANGES_NEEDED", Reject: "REJECTED" } as const;
type Choice = { decision: ReviewDecision["decision"] | null; note: string };
const UNDECIDED: Choice = { decision: null, note: "" };
const VENUE = "venue";

/** Everything the owner sent, with one decision for the venue and one for each waiting court. */
export function ReviewVenue({ requestId, onDone }: { requestId: string; onDone: () => void }) {
  const [review, setReview] = useState<VenueReview | null>(null);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const { cities } = useCities();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await adminService.getVenueReview(requestId);
    if (result.data) setReview(result.data);
    else setError(result.error || "The request could not be loaded.");
  }, [requestId]);
  useEffect(() => void load(), [load]);
  const points = useMemo(
    () =>
      review?.venue.latitude != null && review.venue.longitude != null
        ? [{ id: review.venue.id, title: review.venue.name, latitude: review.venue.latitude, longitude: review.venue.longitude }]
        : [],
    [review],
  );

  if (!review) return error ? <><Notice error={error} /><Action title="Try again" secondary onPress={() => void load()} /></> : <Busy />;
  const { request, venue, owner, courts, hours, closedDates, missing } = review;
  const isOpen = request.status === "PENDING";
  const venueWaits = isOpen && venue.status === "PENDING";
  const waiting = isOpen ? courts.filter((court) => court.status === "PENDING") : [];
  const items = [...(venueWaits ? [VENUE] : []), ...waiting.map((court) => court.id)];
  const ready = items.every((id) => {
    const { decision, note } = choices[id] ?? UNDECIDED;
    return decision === "APPROVED" || (decision && note.trim().length >= 5);
  });
  const decide = (id: string, change: Partial<Choice>) => setChoices((all) => ({ ...all, [id]: { ...(all[id] ?? UNDECIDED), ...change } }));
  const answer = (id: string): ReviewDecision => ({ decision: choices[id].decision!, note: choices[id].decision === "APPROVED" ? null : choices[id].note.trim() });

  async function send() {
    if (!review) return;
    setBusy(true);
    setError(null);
    const result = await adminService.reviewVenue(requestId, {
      version: review.version,
      venue: venueWaits ? answer(VENUE) : null,
      courts: waiting.map((court) => ({ id: court.id, ...answer(court.id) })),
    });
    setBusy(false);
    if (result.data) return onDone();
    setError(result.error || "The decision could not be saved.");
    // The owner changed something, or another admin was faster, so show the newest version.
    if (result.code === "VENUE_CHANGED" || result.code === "ALREADY_REVIEWED") {
      setChoices({});
      await load();
    }
  }

  return (
    <>
      <Card heading="Venue">
        <Text style={styles.title}>{venue.name}</Text>
        <ApprovalBadge status={venue.status} />
        <DemoNote show={venue.demoListing} />
        <Line label="Area" value={venue.areaLabel || "Not chosen"} />
        <Line label="Address" value={venue.location || "Not added"} />
        <Line label="Contact" value={realPhone(venue.contactNumber) || venue.contactNumber || "Not added"} />
        <Line label="Sports" value={venue.sports.join(", ") || "None"} />
        <Line label="About" value={venue.description || "Not added"} />
        {venue.photoUrls.length ? <Gallery urls={venue.photoUrls} /> : null}
        {missing.length ? <Text style={styles.error}>Missing: {missing.map((item) => item.message).join(" ")}</Text> : null}
      </Card>
      <Card heading="Owner">
        <Line label="Name" value={owner.name} />
        <Line label="Email" value={owner.email} />
        <Line label="Phone" value={realPhone(owner.phone) || "Not added"} />
        <Line label="Joined" value={fullDate(owner.joinedAt)} />
        <Line label="Venues" value={String(owner.venues)} />
        {owner.accountStatus === "ACTIVE" ? null : <Text style={styles.error}>This account is suspended.</Text>}
      </Card>
      <Card heading="Map pin">
        {points.length ? <VenueMap points={points} /> : <Text style={styles.text}>No pin.</Text>}
        {points.length ? <Text style={styles.text}>{`${venue.latitude}, ${venue.longitude}`}</Text> : null}
        {pinIsOutside(cities[0]?.areas ?? [], venue.subAreaId || venue.areaId || "", venue.latitude, venue.longitude) ? (
          <Text style={styles.error}>This pin is outside {venue.areaLabel}.</Text>
        ) : null}
      </Card>
      <Card heading="Opening hours">
        <Hours hours={hours} />
        <Line label="Closed" value={closedDates.map((item) => `${dayLabel(item.date)}${item.reason ? ` (${item.reason})` : ""}`).join(", ") || "No closed dates"} />
      </Card>
      {venueWaits ? <Decision title="Decision for the venue" name="Venue" value={choices[VENUE] ?? UNDECIDED} onChange={(change) => decide(VENUE, change)} /> : null}
      {courts.map((court) => (
        <Card key={court.id}>
          <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
            <Text style={[styles.heading, { flex: 1 }]}>{court.areaName ? `${court.areaName} · ` : ""}{court.name}</Text>
            <ApprovalBadge status={court.status} />
          </View>
          <Text style={styles.text}>
            {[court.sport, court.price == null ? "No price" : `${rupees(court.price)} an hour`, court.playFormat, court.isIndoor ? "Indoor" : "Outdoor", court.surface, court.playerCapacity ? `Up to ${court.playerCapacity} players` : ""].filter(Boolean).join(" · ")}
          </Text>
          <Gallery urls={court.photoUrls} />
          {court.hours ? <><Text style={styles.label}>Own hours</Text><Hours hours={court.hours} /></> : <Text style={styles.text}>Same hours as the venue</Text>}
          {court.note ? <Text style={styles.text}>Earlier reason: {court.note}</Text> : null}
          {waiting.includes(court) ? <Decision title={`Decision for ${court.name}`} name={court.name} value={choices[court.id] ?? UNDECIDED} onChange={(change) => decide(court.id, change)} /> : null}
        </Card>
      ))}
      <Notice error={error} />
      {isOpen ? (
        <>
          <Action title={busy ? "Sending…" : "Send decision"} disabled={busy || !ready} onPress={() => void send()} />
          <Text style={styles.text}>{ready ? "The owner gets a notification for each decision." : "Decide on every waiting item. Changes and rejections need a reason."}</Text>
        </>
      ) : (
        <Text style={styles.text}>Reviewed{request.reviewedAt ? ` ${fullDate(request.reviewedAt)}` : ""}. The details above are the venue as it is now.</Text>
      )}
    </>
  );
}

function Decision({ title, name, value, onChange }: { title: string; name: string; value: Choice; onChange: (change: Partial<Choice>) => void }) {
  const chosen = (Object.keys(DECISIONS) as (keyof typeof DECISIONS)[]).find((key) => DECISIONS[key] === value.decision) ?? "";
  return (
    <View style={[styles.slotDivider, { gap: 12 }]}>
      <Choices label={title} accessibilityPrefix={name} options={Object.keys(DECISIONS)} value={chosen} onChange={(key) => onChange({ decision: DECISIONS[key as keyof typeof DECISIONS] })} />
      {value.decision && value.decision !== "APPROVED" ? (
        <FormInput label="Reason for the owner" accessibilityLabel={`${name} reason`} multiline value={value.note} onChangeText={(note) => onChange({ note: note.slice(0, 300) })} />
      ) : null}
    </View>
  );
}

function Hours({ hours }: { hours: OpeningHours[] }) {
  return (
    <>
      {hours.map((day) => (
        <Line key={day.weekday} label={WEEKDAYS[day.weekday].slice(0, 3)} value={day.isOpen ? `${clockLabel(day.opens)} to ${clockLabel(day.closes)}${isNextDay(day.opens, day.closes) ? ", next day" : ""}` : "Closed"} />
      ))}
    </>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      <Text style={[styles.text, { width: 62, color: "#A0A5AD" }]}>{label}</Text>
      <Text style={[styles.text, { flex: 1 }]}>{value}</Text>
    </View>
  );
}
