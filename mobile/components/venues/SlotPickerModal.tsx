import React, { useEffect, useState } from "react";
import { Modal, Pressable, SafeAreaView, ScrollView, Text, View } from "../theme/Primitives";
import { Ionicons } from "../theme/Icons";
import { COLORS } from "../../constants/theme";
import { venueService } from "../../services/venueService";
import { useAuthStore } from "../../store/useAuthStore";
import type { Sport } from "../../types";
import type { Venue } from "../../types/venue";
import type { PickedSlots } from "../../utils/venueCalendar";
import { AreaPicker } from "../locations/AreaPicker";
import { VenueCalendar } from "./VenueCalendar";
import { DemoNote } from "./DemoNote";
import { SlotSummary } from "./SlotSummary";
import { Action, Busy, Card, Notice, styles } from "./VenueUI";

interface Props {
  sport: Sport;
  onClose: () => void;
  onChoose: (venue: Venue, picked: PickedSlots) => void;
}

/** Choose areas, a venue there and its free hours. Only courts for this sport are offered. */
export function SlotPickerModal({ sport, onClose, onChoose }: Props) {
  const userId = useAuthStore((state) => state.currentUser?.id);
  const [venues, setVenues] = useState<Venue[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [areas, setAreas] = useState<string[]>([]);
  const [venue, setVenue] = useState<Venue | null>(null);
  const [picked, setPicked] = useState<PickedSlots | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    venueService
      .inAreas(sport, areas)
      // Owners cannot book their own venue.
      .then((found) => active && setVenues(found.filter((v) => v.ownerId !== userId && v.spaces.some((court) => court.sport === sport))))
      .catch((e: Error) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [sport, userId, areas, attempt]);

  const showVenues = () => {
    setVenue(null);
    setPicked(null);
  };
  return (
    <Modal visible animationType="fade" onRequestClose={() => (venue ? showVenues() : onClose())}>
      <SafeAreaView style={styles.page} edges={["top", "bottom"]}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderBottomWidth: 1, borderColor: COLORS.border }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.heading}>{venue ? venue.name : "Choose a venue"}</Text>
            <Text style={styles.text}>{venue ? "Tap one or more slots in a row." : `Courts for ${sport}`}</Text>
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
        <ScrollView key={venue?.id ?? "venues"} keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 16 }}>
          {venue ? (
            <>
              <Text style={styles.text}>{venue.location}</Text>
              <DemoNote show={venue.demoListing} />
              <VenueCalendar venueId={venue.id} sport={sport} onlyAvailable picked={picked} onPick={setPicked} />
              <Action title="Back to venues" secondary onPress={showVenues} />
            </>
          ) : (
            <>
              <AreaPicker value={areas} onChange={setAreas} />
              {error ? (
                <>
                  <Notice error={error} />
                  <Action title="Try again" secondary onPress={() => setAttempt((n) => n + 1)} />
                </>
              ) : !venues ? (
                <Busy />
              ) : !venues.length ? (
                <Text style={styles.text}>
                  {areas.length
                    ? `No approved venue in these areas has a ${sport} court. Try another area.`
                    : `No approved venue has a ${sport} court yet. Close this and tap “My venue isn't listed”.`}
                </Text>
              ) : (
                venues.map((v) => {
                  const courts = v.spaces.filter((court) => court.sport === sport).length;
                  return (
                    <Pressable key={v.id} accessibilityRole="button" accessibilityLabel={`Choose ${v.name}`} onPress={() => setVenue(v)}>
                      <Card>
                        <Text style={styles.heading}>{v.name}</Text>
                        <Text style={styles.text}>{v.areaLabel || v.location}</Text>
                        <Text style={styles.text}>{courts} {courts === 1 ? "court" : "courts"} for {sport}</Text>
                        <DemoNote show={v.demoListing} />
                      </Card>
                    </Pressable>
                  );
                })
              )}
            </>
          )}
        </ScrollView>
        {venue && picked ? (
          <View style={{ padding: 16, gap: 10, borderTopWidth: 1, borderColor: COLORS.border }}>
            <SlotSummary picked={picked} />
            <Action title={picked.slots.length === 1 ? "Use this slot" : "Use these slots"} onPress={() => onChoose(venue, picked)} />
          </View>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}
