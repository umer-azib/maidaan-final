import React, { useCallback, useState } from "react";
import { Text, Linking } from "../../components/theme/Primitives";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import {
  Page,
  Card,
  Action,
  Choices,
  Notice,
  Busy,
  Gallery,
  styles,
} from "../../components/venues/VenueUI";
import { DemoNote } from "../../components/venues/DemoNote";
import { ReserveSlot } from "../../components/venues/ReserveSlot";
import { VenueCalendar } from "../../components/venues/VenueCalendar";
import type { CalendarSlot } from "../../types/calendar";
import { rupees, type PickedSlots } from "../../utils/venueCalendar";
import { Venue } from "../../types/venue";
import { venueService } from "../../services/venueService";
import { chatService } from "../../services/chatService";
import { useAuthStore } from "../../store/useAuthStore";
export default function PublicHub() {
  const { id, date, courtId, startsAt, hours } = useLocalSearchParams<{ id: string; date?: string; courtId?: string; startsAt?: string; hours?: string }>(),
    currentId = useAuthStore((s) => s.currentUser?.id);
  const [hub, setHub] = useState<Venue | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [sport, setSport] = useState("All"),
    [reload, setReload] = useState(0);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      setError(null);
      venueService
        .details(id)
        .then((v) => {
          if (active) setHub(v);
        })
        .catch((e) => {
          if (active) setError(e.message);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }, [id, reload]),
  );
  const [picked, setPicked] = useState<PickedSlots | null>(null);
  const [calendarKey, setCalendarKey] = useState(0);
  const ownerId = hub?.ownerId ?? hub?.id ?? "";
  async function contact() {
    if (!hub) return;
    setBusy(true);
    try {
      const room = await chatService.openDirectChat(ownerId);
      router.push(`/chat/${room.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to open chat.");
    } finally {
      setBusy(false);
    }
  }
  async function open(url: string) {
    try {
      await Linking.openURL(url);
    } catch {
      setError("Unable to open this link on your device.");
    }
  }
  const openSlot = (slot: CalendarSlot) => router.push(slot.matchId ? `/match/${slot.matchId}` : `/bookings/${slot.bookingId}`);
  return (
    <Page
      title={hub?.name || "Hub details"}
      footer={
        picked && hub ? (
          <ReserveSlot
            key={picked.court.id + picked.slots.map((slot) => slot.startsAt).join()}
            venue={hub}
            picked={picked}
            onClose={() => setPicked(null)}
            onChanged={() => setCalendarKey((n) => n + 1)}
          />
        ) : undefined
      }
    >
      <Notice error={error} />
      {error ? (
        <Action
          title="Reload venue"
          secondary
          onPress={() => setReload((n) => n + 1)}
        />
      ) : null}
      {loading ? (
        <Busy />
      ) : hub ? (
        <>
          {hub.photoUrls.length || !hub.spaces.some((space) => space.photoUrls.length) ? <Gallery urls={hub.photoUrls} /> : null}
          <Text style={styles.title}>{hub.name}</Text>
          <Text style={styles.text}>
            {hub.isVerified ? "Approved venue" : "Not approved yet"}
          </Text>
          <DemoNote show={hub.demoListing} />
          <Card>
            <Text style={styles.heading}>{hub.location}</Text>
            {hub.areaLabel ? <Text style={styles.text}>{hub.areaLabel}, {hub.cityName}</Text> : null}
            {hub.description ? (
              <Text style={styles.text}>{hub.description}</Text>
            ) : null}
            <Action
              title="View location on map"
              secondary
              onPress={() =>
                open(
                  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(hub.latitude != null && hub.longitude != null ? `${hub.latitude},${hub.longitude}` : hub.location)}`,
                )
              }
            />
            {currentId !== ownerId ? (
              <Action
                title={busy ? "Opening chat…" : "Contact venue owner"}
                disabled={busy}
                onPress={contact}
              />
            ) : null}
            {hub.contactNumber ? (
              <>
                <Text style={styles.text}>{hub.contactNumber}</Text>
                <Action
                  title="Call venue"
                  secondary
                  onPress={() =>
                    open(`tel:${hub.contactNumber.replace(/[^\d+]/g, "")}`)
                  }
                />
              </>
            ) : null}
          </Card>
          <Text style={styles.heading}>Choose a date</Text>
          <Text style={styles.text}>
            Slots last one hour. Tap one or more in a row on the same court. Pay at the venue.
          </Text>
          <Choices
            label="Filter sport"
            options={[
              "All",
              ...Array.from(
                new Set([...hub.sports, ...hub.spaces.map((s) => s.sport)]),
              ),
            ]}
            value={sport}
            onChange={setSport}
          />
          <VenueCalendar venueId={hub.id} sport={sport} picked={picked} reloadKey={calendarKey} initial={date && courtId && startsAt ? { date, courtId, startsAt, hours: Number(hours) || 1 } : undefined} onPick={setPicked} onOpen={openSlot} />
          <Text style={styles.heading}>Courts</Text>
          {hub.spaces
            .filter((s) => sport === "All" || s.sport === sport)
            .map((s) => (
              <Card key={s.id}>
                <Text style={styles.heading}>
                  {s.areaName ? `${s.areaName} · ` : ""}
                  {s.name}
                </Text>
                <Gallery urls={s.photoUrls} />
                <Text style={styles.text}>
                  {s.sport} · {s.playFormat || "Playing format not specified"} ·{" "}
                  {s.isIndoor ? "Indoor" : "Outdoor"}
                  {s.surface ? ` · ${s.surface}` : ""}
                  {s.playerCapacity
                    ? ` · Up to ${s.playerCapacity} players`
                    : ""}
                  {s.price == null ? "" : ` · ${rupees(s.price)} an hour`}
                  {s.status === "LIMITED" ? " · Limited hours" : ""}
                </Text>
              </Card>
            ))}
          {!hub.spaces.length ? (
            <Text style={styles.text}>
              The owner has not published playing spaces yet.
            </Text>
          ) : null}
        </>
      ) : null}
    </Page>
  );
}
