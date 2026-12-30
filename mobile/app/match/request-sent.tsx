import { formatMatchWhen } from "../../utils/matchSchedule";
import { ArtworkScrollView as ThemedScroll } from "../../components/ui/Artwork";
import { ThemedScreen } from "../../components/ui/ThemedScreen";
import React, { useState, useCallback } from "react";
import { View, Text, Pressable, Image, ActivityIndicator } from "../../components/theme/Primitives";

import { useLocalSearchParams, router, useFocusEffect } from "expo-router";
import { Ionicons, MaterialCommunityIcons } from "../../components/theme/Icons";
import { ArenaHeader } from "../../components/ui/ArenaHeader";
import { ArenaBadge } from "../../components/ui/ArenaBadge";
import { IMAGES } from "../../constants/images";
import { MatchSlotItem } from "../../constants/matches";
import { matchService } from "../../services/matchService";
import type { JoinRequestStatus } from "../../services/joinRequestService";
import {
  matchLifecycleService,
  type MatchState,
} from "../../services/matchLifecycleService";
import { MatchActionBar } from "../../components/matches/MatchActionBar";
import { useMatchEvents } from "../../utils/useMatchEvents";
import { Sport } from "../../types";

const getSportPhoto = (sport: Sport) => {
  switch (sport) {
    case "football":
      return IMAGES.arenaMatch;
    case "cricket":
      return IMAGES.arenaGround;
    case "padel":
      return IMAGES.arenaTeam;
    case "badminton":
      return IMAGES.arenaOnboard;
    default:
      return IMAGES.arenaHome;
  }
};

const getSportIcon = (
  sport: Sport,
): "cricket" | "badminton" | "tennis" | "soccer" => {
  switch (sport) {
    case "cricket":
      return "cricket";
    case "badminton":
      return "badminton";
    case "padel":
      return "tennis";
    case "football":
    default:
      return "soccer";
  }
};

const COPY: Record<JoinRequestStatus, { title: string; text: string; badge: string }> = {
  PENDING: { title: "Request sent", text: "The captain has your request. This page updates when they answer.", badge: "Pending" },
  ACCEPTED: { title: "You're in", text: "The captain confirmed your spot in this match.", badge: "Confirmed" },
  REJECTED: { title: "Request not accepted", text: "The captain did not accept this request. You can ask again while there is space.", badge: "Not accepted" },
  INVITED: { title: "You're invited", text: "The captain invited you to join. Open the invite to answer.", badge: "Invited" },
  DECLINED: { title: "Invite declined", text: "You declined the captain's invite. You can still ask to join.", badge: "Declined" },
  EXPIRED: { title: "Request ended", text: "It was cancelled or the time to answer ran out. You can ask to join again.", badge: "Ended" },
  LEFT: { title: "You left this match", text: "Your spot is open again. You can ask to join again.", badge: "Left" },
};
const SPAM_TEXT = "You have asked to join this match several times, so the captain may not see this request.";

export default function RequestSentScreen() {
  const { matchId } = useLocalSearchParams<{ matchId?: string }>();

  const [match, setMatch] = useState<MatchSlotItem | null>(null);
  const [state, setState] = useState<MatchState | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const isMountedRef = React.useRef(true);

  const loadData = useCallback(async (quiet = false) => {
    try {
      if (isMountedRef.current) setError(null);

      // Load match details if matchId available
      if (matchId) {
        const matchData = await matchService.getMatchById(matchId, quiet);
        if (isMountedRef.current) {
          setMatch(matchData);
        }
      }

      const nextState = matchId ? await matchLifecycleService.state(matchId) : null;
      if (isMountedRef.current) setState(nextState);
    } catch (err: any) {
      if (isMountedRef.current) {
        console.warn("[RequestSentScreen] Failed to load request status:", err);
        setError(
          "Unable to load latest request status. Please check your connection.",
        );
      }
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  }, [matchId]);

  useFocusEffect(
    useCallback(() => {
      isMountedRef.current = true;
      loadData();
      return () => {
        isMountedRef.current = false;
      };
    }, [loadData]),
  );

  const handleBackToDiscover = () => {
    router.replace("/(tabs)/discover");
  };

  const status = state?.request?.status ?? "PENDING";
  const copy = COPY[status];
  useMatchEvents(() => void loadData(true), matchId);

  return (
    <ThemedScreen className="flex-1 bg-transparent" edges={["top", "bottom"]}>
      {/* Modern Header */}
      <ArenaHeader
        title="Request Status"
        subtitle={match?.title}
        showBack
        onBack={handleBackToDiscover}
      />

      <ThemedScroll
        kind="venues"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 40 }}
        className="flex-1"
      >
        {isLoading || !match || !state ? (
          <View className="py-20 items-center justify-center">
            {isLoading ? (
              <ActivityIndicator size="large" color="#E85D26" />
            ) : (
              <Text className="text-[#A0A5AD] text-sm text-center px-6">
                {error ?? "This match could not be found."}
              </Text>
            )}
          </View>
        ) : (
          <>
            <View className="px-5 pt-6 items-center">
              {/* Status Icon */}
              {status === "ACCEPTED" ? (
                <View className="w-16 h-16 rounded-full bg-[#E85D26]/15 border-2 border-[#E85D26] items-center justify-center mb-4">
                  <Ionicons name="checkmark-done" size={32} color="#E85D26" />
                </View>
              ) : status === "REJECTED" || status === "DECLINED" || status === "EXPIRED" || status === "LEFT" ? (
                <View className="w-16 h-16 rounded-full bg-[#F4A261]/15 border-2 border-[#F4A261] items-center justify-center mb-4">
                  <Ionicons name="close" size={32} color="#F4A261" />
                </View>
              ) : (
                <View className="w-16 h-16 rounded-full bg-[#E85D26]/10 border-2 border-[#E85D26]/40 items-center justify-center mb-4">
                  <Ionicons name="checkmark-sharp" size={32} color="#E85D26" />
                </View>
              )}

              <Text className="text-[#FFFFFF] text-2xl font-bold text-center">
                {copy.title}
              </Text>
              <Text className="text-[#A0A5AD] text-sm text-center mt-2 max-w-[320px] leading-5">
                {status === "PENDING" && state.request?.isSpam
                  ? SPAM_TEXT
                  : copy.text}
              </Text>
            </View>

            {/* Match Summary Ticket */}
            {match && (
              <View className="mx-4 mt-4 bg-[#141518]/25 border border-white/[0.08] rounded-2xl overflow-hidden shadow-sm">
                <View className="h-28 w-full relative bg-[#1B1D22]">
                  <Image
                    source={getSportPhoto(match.sport)}
                    className="w-full h-full object-cover"
                    resizeMode="cover"
                  />
                  <View className="absolute inset-0 bg-[#0C0D0E]/60" />

                  <View className="absolute top-3 left-3 right-3 flex-row flex-wrap gap-2 items-center justify-between">
                    <View className="flex-row items-center bg-[#141518]/90 px-2.5 py-1 rounded-lg border border-white/[0.08]">
                      <MaterialCommunityIcons
                        name={getSportIcon(match.sport)}
                        size={12}
                        color="#E85D26"
                        style={{ marginRight: 4 }}
                      />
                      <Text className="text-[#FFFFFF] text-[10px] font-bold uppercase tracking-wider">
                        {match.sportLabel}
                      </Text>
                    </View>

                    <ArenaBadge
                      label={copy.badge}
                      variant={status === "ACCEPTED" ? "olive" : "stone"}
                    />
                  </View>

                  <View className="absolute bottom-2.5 left-3 right-3">
                    <Text
                      numberOfLines={1}
                      className="text-[#FFFFFF] text-base font-bold uppercase tracking-tight"
                    >
                      {match.title}
                    </Text>
                  </View>
                </View>

                <View className="p-4">
                  <View className="flex-row flex-wrap gap-2 items-center justify-between pb-3 border-b border-dashed border-white/[0.08]">
                    <View>
                      <Text className="text-[#5C616A] text-[10px] font-bold uppercase">
                        SCHEDULED TIME
                      </Text>
                      <Text className="text-[#FFFFFF] text-xs font-bold uppercase mt-0.5">
                        {formatMatchWhen(match.date, match.startTime || match.time)}
                      </Text>
                    </View>

                    <View className="items-end">
                      <Text className="text-[#5C616A] text-[10px] font-bold uppercase">
                        SKILL LEVEL
                      </Text>
                      <Text className="text-[#FFFFFF] text-xs font-bold uppercase mt-0.5">
                        {match.skillLevel}
                      </Text>
                    </View>
                  </View>

                  <View className="mt-3 flex-row items-start">
                    <Ionicons
                      name="location-sharp"
                      size={14}
                      color="#E85D26"
                      style={{ marginTop: 1 }}
                    />
                    <View className="ml-1.5 flex-1">
                      <Text className="text-[#FFFFFF] text-xs font-bold">
                        {match.groundName}
                      </Text>
                      <Text className="text-[#A0A5AD] text-[11px] font-medium">
                        {match.area}
                      </Text>
                    </View>
                  </View>

                  <View className="mt-3.5 pt-3 border-t border-white/[0.08] flex-row items-center justify-between">
                    <View className="flex-row items-center flex-1 pr-2">
                      <View className="w-8 h-8 rounded-lg bg-[#1B1D22] items-center justify-center mr-2 border border-white/[0.08]">
                        <Ionicons
                          name="shield-outline"
                          size={14}
                          color="#E85D26"
                        />
                      </View>
                      <View>
                        <Text className="text-[#5C616A] text-[10px] font-bold uppercase">
                          REQUEST SENT TO
                        </Text>
                        <Text className="text-[#FFFFFF] text-xs font-bold uppercase">
                          {match.captainName || "Team Captain"}
                        </Text>
                      </View>
                    </View>

                    <View className="bg-[#1B1D22] px-2.5 py-1 rounded-lg border border-white/[0.08]">
                      <Text className="text-[#A0A5AD] text-[10px] font-bold uppercase">
                        MATCH HOST
                      </Text>
                    </View>
                  </View>
                </View>
              </View>
            )}

            <View className="mx-4 mt-6">
              <MatchActionBar
                matchId={match.id}
                state={state}
                canPlay
                onChanged={() => loadData(true)}
              />
              <Pressable
                onPress={() => router.push(`/match/${match.id}`)}
                accessibilityRole="button"
                className="min-h-[44px] items-center justify-center mt-2"
              >
                <Text className="text-[#E85D26] text-sm font-semibold">
                  View match details
                </Text>
              </Pressable>
            </View>
          </>
        )}
      </ThemedScroll>
    </ThemedScreen>
  );
}
