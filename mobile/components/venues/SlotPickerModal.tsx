import React, { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, SafeAreaView, ScrollView, Text, View } from "../theme/Primitives";
import { Ionicons } from "../theme/Icons";
import { COLORS } from "../../constants/theme";
import { venueService } from "../../services/venueService";
import { useAuthStore } from "../../store/useAuthStore";
import type { Sport } from "../../types";
import type { Venue } from "../../types/venue";
import { VenueCalendar, type PickedSlot } from "./VenueCalendar";
import { DemoNote } from "./DemoNote";
import { Action, Busy, Card, Choices, Notice, styles } from "./VenueUI";

interface Props {
  sport: Sport;
  onClose: () => void;
  onChoose: (venue: Venue, picked: PickedSlot) => void;
}
const areaOf = (venue: Venue) => venue.areaLabel || "Other areas";

/** Choose an area, a venue there and one of its free slots. Only courts for this sport are offered. */
export function SlotPickerModal({ sport, onClose, onChoose }: Props) {
  const userId = useAuthStore((state) => state.currentUser?.id);
  const [venues, setVenues] = useState<Venue[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [area, setArea] = useState<string | null>(null);
  const [venue, setVenue] = useState<Venue | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    venueService
      .inAreas(sport)
      // Owners cannot book their own venue.
      .then((found) => active && setVenues(found.filter((v) => v.ownerId !== userId && v.spaces.some((court) => court.sport === sport))))
      .catch((e: Error) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [sport, userId, attempt]);

  const areas = useMemo(
    () => [...new Set((venues ?? []).map(areaOf))].sort((a, b) => a.localeCompare(b, "en", { numeric: true })),
    [venues],
  );
  const back = () => (venue ? setVenue(null) : onClose());

  return (
    <Modal visible animationType="fade" onRequestClose={back}>
      <SafeAreaView style={styles.page} edges={["top", "bottom"]}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderBottomWidth: 1, borderColor: COLORS.border }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.heading}>{venue ? venue.name : "Choose a venue"}</Text>
            <Text style={styles.text}>{venue ? "Tap a free slot to use it." : `Courts for ${sport}`}</Text>
          </View>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close venue picker"
            style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
          >
            <Ionicons name="close" size={22} color="#FFFFFF" />
          </Pressable>
        </View>
        <ScrollView key={venue?.id ?? "venues"} contentContainerStyle={{ padding: 16, gap: 16 }}>
          {venue ? (
            <>
              <Text style={styles.text}>{venue.location}</Text>
              <DemoNote show={venue.demoListing} />
              <VenueCalendar venueId={venue.id} sport={sport} onlyAvailable onPick={(picked) => onChoose(venue, picked)} />
              <Action title="Back to venues" secondary onPress={() => setVenue(null)} />
            </>
          ) : error ? (
            <>
              <Notice error={error} />
              <Action title="Try again" secondary onPress={() => setAttempt((n) => n + 1)} />
            </>
          ) : !venues ? (
            <Busy />
          ) : !venues.length ? (
            <Text style={styles.text}>No approved venue has a {sport} court yet. Close this and tap “My venue isn't listed”.</Text>
          ) : (
            <>
              <Choices label="Lahore area" options={areas} value={area ?? ""} onChange={setArea} />
              {area ? null : <Text style={styles.text}>Choose an area to see its venues.</Text>}
              {venues.filter((v) => areaOf(v) === area).map((v) => {
                const courts = v.spaces.filter((court) => court.sport === sport).length;
                return (
                  <Pressable key={v.id} accessibilityRole="button" accessibilityLabel={`Choose ${v.name}`} onPress={() => setVenue(v)}>
                    <Card>
                      <Text style={styles.heading}>{v.name}</Text>
                      <Text style={styles.text}>{v.location}</Text>
                      <Text style={styles.text}>{courts} {courts === 1 ? "court" : "courts"} for {sport}</Text>
                      <DemoNote show={v.demoListing} />
                    </Card>
                  </Pressable>
                );
              })}
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
