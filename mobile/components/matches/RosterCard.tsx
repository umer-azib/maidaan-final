import React from "react";
import { Text, View } from "../theme/Primitives";
import { Ionicons } from "../theme/Icons";
import type { RosterPlayer } from "../../services/matchLifecycleService";

/** Real confirmed players, open spots, and the places the captain is filling. */
export function RosterCard({ players, openSlots, total }: { players: RosterPlayer[] | null; openSlots: number; total: number }) {
  const confirmed = players?.length ?? 0;
  const kept = Math.max(0, total - confirmed - openSlots);
  return (
    <View className="bg-[#141518]/25 border border-white/[0.08] rounded-2xl p-4 shadow-sm">
      <Text style={{ color: "#FFFFFF" }} className="text-white text-sm font-bold">Players</Text>
      <Text style={{ color: "#A0A5AD" }} className="text-sm mt-1 mb-3">
        {players
          ? [`${confirmed} confirmed`, `${openSlots} open`, kept > 0 ? `${kept} kept by the captain` : null].filter(Boolean).join(", ") + ` of ${total}`
          : "Loading players..."}
      </Text>
      {(players ?? []).map((player, index) => (
        <View key={`${player.name}-${index}`} className="flex-row items-center py-2 border-t border-white/[0.06]">
          <Ionicons name={player.isCaptain ? "star" : "person"} size={14} color={player.isCaptain ? "#E85D26" : "#A0A5AD"} />
          <Text numberOfLines={1} style={{ color: "#FFFFFF" }} className="text-sm font-semibold ml-2 flex-1">
            {player.name}{player.isCaptain ? " (captain)" : ""}
          </Text>
          {player.skillLevel ? (
            <Text style={{ color: "#A0A5AD" }} className="text-xs capitalize ml-2">{player.skillLevel}</Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}
