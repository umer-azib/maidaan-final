import React, { useCallback, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { Pressable, Text, View } from "../theme/Primitives";
import { APPROVAL_LABELS } from "../../types/venue";
import { useAuthStore } from "../../store/useAuthStore";
import { useVenueStore } from "../../store/useVenueStore";
import { venueService, type OwnedVenue } from "../../services/venueService";

const chip = "min-h-[44px] px-4 rounded-full border justify-center ";
const title = (venue: OwnedVenue) => venue.name + (venue.status === "APPROVED" ? "" : ` (${APPROVAL_LABELS[venue.status]})`);

/** Lets an owner with several venues choose which one the workspace shows. */
export function VenueSwitcher({ onChange }: { onChange: () => void }) {
  const userId = useAuthStore((state) => state.currentUser?.id);
  const { selected, select } = useVenueStore();
  const [venues, setVenues] = useState<OwnedVenue[]>([]);
  const [open, setOpen] = useState(false);
  useFocusEffect(
    useCallback(() => {
      venueService.mine().then(setVenues).catch(() => {});
    }, []),
  );
  const currentId = selected && selected.userId === userId ? selected.venueId : userId;
  const current = venues.find((venue) => venue.id === currentId);
  // A long list would push the page down, so it opens from the current venue's name.
  const folds = venues.length > 3;
  return (
    <View className="mb-4" style={{ gap: 8 }}>
      {folds ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Change venue, ${current ? title(current) : "none chosen"}`}
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen(!open)}
          style={{ gap: 10 }}
          className="min-h-[48px] px-4 py-2 rounded-2xl border flex-row items-center bg-[#1B1E22] border-white/[0.12]"
        >
          <Text className="text-white text-sm font-bold flex-1">{current ? title(current) : "Choose a venue"}</Text>
          <Text className="text-[#A0A5AD] text-xs">{venues.length} venues</Text>
          <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color="#A0A5AD" />
        </Pressable>
      ) : null}
      <View className="flex-row flex-wrap" style={{ gap: 8 }}>
        {venues.length > 1 && (open || !folds)
          ? venues.map((venue) => {
              const active = venue.id === currentId;
              return (
                <Pressable
                  key={venue.id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`${venue.name}, ${APPROVAL_LABELS[venue.status]}`}
                  onPress={() => {
                    setOpen(false);
                    if (!userId || active) return;
                    select(userId, venue.id);
                    onChange();
                  }}
                  className={chip + (active ? "bg-[#E85D26] border-[#E85D26]" : "bg-[#141518]/25 border-white/[0.12]")}
                >
                  <Text style={{ color: active ? "#0C0D0E" : "#FFFFFF" }} className="text-sm font-semibold">{title(venue)}</Text>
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
    </View>
  );
}
