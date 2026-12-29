import React, { useCallback, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { Pressable, Text, View } from "../theme/Primitives";
import { useAuthStore } from "../../store/useAuthStore";
import { useVenueStore } from "../../store/useVenueStore";
import { venueService, type OwnedVenue } from "../../services/venueService";

/** Lets an owner with several venues choose which one the workspace shows. */
export function VenueSwitcher({ onChange }: { onChange: () => void }) {
  const userId = useAuthStore((state) => state.currentUser?.id);
  const { selected, select } = useVenueStore();
  const [venues, setVenues] = useState<OwnedVenue[]>([]);
  useFocusEffect(
    useCallback(() => {
      venueService.mine().then(setVenues).catch(() => {});
    }, []),
  );
  const currentId = selected && selected.userId === userId ? selected.venueId : userId;
  const chip = "min-h-[44px] px-4 rounded-full border justify-center ";
  return (
    <View className="flex-row flex-wrap mb-4" style={{ gap: 8 }}>
      {venues.length > 1
        ? venues.map((venue) => {
            const active = venue.id === currentId;
            return (
              <Pressable
                key={venue.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${venue.name}, ${venue.isVerified ? "approved" : "not approved yet"}`}
                onPress={() => {
                  if (!userId || active) return;
                  select(userId, venue.id);
                  onChange();
                }}
                className={chip + (active ? "bg-[#E85D26] border-[#E85D26]" : "bg-[#141518]/25 border-white/[0.12]")}
              >
                <Text style={{ color: active ? "#0C0D0E" : "#FFFFFF" }} className="text-sm font-semibold">
                  {venue.name}
                  {venue.isVerified ? "" : " (not approved)"}
                </Text>
              </Pressable>
            );
          })
        : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push({ pathname: "/hub/profile", params: { add: "1" } })}
        className={chip + "border-dashed border-[#E85D26]"}
      >
        <Text style={{ color: "#E85D26" }} className="text-sm font-semibold">Add a venue</Text>
      </Pressable>
    </View>
  );
}
