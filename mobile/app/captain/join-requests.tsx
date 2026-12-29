import { isActiveCapability } from "../../utils/capabilities";
import { ArtworkScrollView as ThemedScroll } from "../../components/ui/Artwork";
import { ThemedScreen } from "../../components/ui/ThemedScreen";
import React, { useState, useMemo, useCallback } from "react";
import {
  View,
  Text,
  Pressable,
  Image,
  ActivityIndicator,
} from "../../components/theme/Primitives";

import { router, useLocalSearchParams, useFocusEffect } from "expo-router";
import { Ionicons } from "../../components/theme/Icons";
import { useAuthStore } from "../../store/useAuthStore";
import { MatchSlotItem } from "../../constants/matches";
import { matchService } from "../../services/matchService";
import {
  joinRequestService,
  CaptainJoinRequest,
} from "../../services/joinRequestService";
import { ArenaHeader } from "../../components/ui/ArenaHeader";
import { ArenaBadge } from "../../components/ui/ArenaBadge";
import { CaptainRequestRow } from "../../components/matches/CaptainRequestRow";
import { useMatchEvents } from "../../utils/useMatchEvents";
import {
  REQUEST_FILTERS,
  requestFilter,
  type RequestFilter,
} from "../../utils/requestFilters";
import { PrimaryButton } from "../../components/ui/PrimaryButton";
import { IMAGES } from "../../constants/images";

export default function JoinRequestsScreen() {
  const { matchId: routeMatchId } = useLocalSearchParams<{
    matchId?: string;
  }>();
  const { currentUser, roles, activeMode, captainProfile } = useAuthStore();

  // Role resolution
  const isCaptain = isActiveCapability(roles, activeMode, "TEAM_CAPTAIN");

  // Filter tab state
  const [activeFilter, setActiveFilter] = useState<RequestFilter>("pending");

  // Real backend join requests and owned fixtures
  const [requests, setRequests] = useState<CaptainJoinRequest[]>([]);
  const [ownedFixtures, setOwnedFixtures] = useState<MatchSlotItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Per-request action processing state
  const [processingRequestId, setProcessingRequestId] = useState<string | null>(
    null,
  );
  const [actionError, setActionError] = useState<string | null>(null);

  const [notice, setNotice] = useState<string | null>(null);

  const isMountedRef = React.useRef(true);

  // Load real captain fixtures and their requests
  const loadData = useCallback(async (quiet = false) => {
    try {
      if (isMountedRef.current) setError(null);

      const fixtures = await matchService.getCaptainMatches(quiet);
      if (isMountedRef.current) {
        setOwnedFixtures(fixtures);
      }

      if (fixtures.length === 0) {
        if (isMountedRef.current) {
          setRequests([]);
        }
        return;
      }

      if (routeMatchId) {
        const matchRequests =
          await joinRequestService.getMatchJoinRequests(routeMatchId, quiet);
        if (isMountedRef.current) {
          setRequests(matchRequests);
        }
      } else {
        const allRequestsPromises = fixtures.map((f) =>
          joinRequestService.getMatchJoinRequests(f.id, quiet).catch(() => []),
        );
        const results = await Promise.all(allRequestsPromises);
        if (isMountedRef.current) {
          setRequests(results.flat());
        }
      }
    } catch (err: any) {
      if (isMountedRef.current) {
        console.warn(
          "[JoinRequestsScreen] Error loading captain requests:",
          err,
        );
        setError(
          "Unable to load join requests from server. Please check your connection.",
        );
      }
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  }, [routeMatchId]);

  useFocusEffect(
    useCallback(() => {
      isMountedRef.current = true;
      loadData();
      return () => {
        isMountedRef.current = false;
      };
    }, [loadData]),
  );

  // =========================================================================
  // 1. ROLE GUARD: NON-CAPTAIN USER ACCESS
  // =========================================================================
  const fixturesMap = useMemo(() => {
    const map = new Map<string, MatchSlotItem>();
    for (const f of ownedFixtures) {
      map.set(f.id, f);
    }
    return map;
  }, [ownedFixtures]);

  const counts = useMemo(() => {
    const result = {} as Record<RequestFilter, number>;
    for (const { key } of REQUEST_FILTERS) result[key] = 0;
    for (const request of requests) result[requestFilter(request)] += 1;
    return result;
  }, [requests]);
  const displayedRequests = useMemo(
    () => requests.filter((request) => requestFilter(request) === activeFilter),
    [requests, activeFilter],
  );
  useMatchEvents(() => void loadData(true));

  if (!isCaptain) {
    return (
      <ThemedScreen className="flex-1 bg-transparent" edges={["top"]}>
        <ArenaHeader
          title="Join Requests"
          subtitle="Role Restriction"
          showBack
          onBack={() => router.replace("/(tabs)/discover")}
        />
        <View className="flex-1 items-center justify-center p-6 bg-[#0C0D0E]">
          <View className="w-16 h-16 rounded-full bg-[#F4A261]/10 items-center justify-center border border-[#F4A261]/30 mb-5">
            <Ionicons name="lock-closed" size={28} color="#F4A261" />
          </View>

          <ArenaBadge label="CAPTAIN REQUIRED" variant="rust" size="md" />

          <Text className="text-[#FFFFFF] text-lg font-black uppercase tracking-tight text-center mt-3">
            Captain Access Required
          </Text>

          <Text className="text-[#A0A5AD] text-sm text-center mt-2 max-w-[310px] leading-5">
            Player join request management is restricted to Team Captain
            accounts.
          </Text>

          <View className="w-full mt-6 space-y-3">
            <PrimaryButton
              title="RETURN TO DISCOVER"
              variant="primary"
              onPress={() => router.replace("/(tabs)/discover")}
            />
          </View>
        </View>
      </ThemedScreen>
    );
  }

  // =========================================================================
  // 2. MISSING CAPTAIN PROFILE: ONBOARDING REQUIRED
  // =========================================================================
  if (!captainProfile) {
    return (
      <ThemedScreen className="flex-1 bg-transparent" edges={["top"]}>
        <ArenaHeader
          title="Join Requests"
          subtitle="Setup Required"
          showBack
          onBack={() => router.replace("/captain/dashboard")}
        />
        <View className="flex-1 items-center justify-center p-6 bg-[#0C0D0E]">
          <View className="w-16 h-16 rounded-full bg-[#1B1D22] border border-white/[0.08] items-center justify-center mb-5">
            <Ionicons name="clipboard-outline" size={30} color="#A0A5AD" />
          </View>

          <ArenaBadge label="PROFILE REQUIRED" variant="stone" size="md" />

          <Text className="text-[#FFFFFF] text-lg font-black uppercase tracking-tight text-center mt-3">
            Captain Profile Not Set
          </Text>

          <Text className="text-[#A0A5AD] text-sm text-center mt-2 max-w-[310px] leading-5">
            Please complete your captain setup before reviewing player join
            requests.
          </Text>

          <View className="w-full mt-6 space-y-3">
            <PrimaryButton
              title="COMPLETE CAPTAIN SETUP"
              variant="primary"
              onPress={() => router.push("/onboarding/captain-setup")}
            />
            <PrimaryButton
              title="RETURN TO CAPTAIN DESK"
              variant="outline"
              onPress={() => router.replace("/captain/dashboard")}
            />
          </View>
        </View>
      </ThemedScreen>
    );
  }

  const decide = async (
    request: CaptainJoinRequest,
    action: "ACCEPT" | "REJECT",
  ) => {
    if (processingRequestId) return;
    setProcessingRequestId(request.id);
    setActionError(null);
    setNotice(null);
    try {
      const result = await joinRequestService.updateJoinRequest(
        request.id,
        action,
      );
      setNotice(
        result.outcome === "INVITED"
          ? `Invite sent to ${request.playerName}. They join when they accept it.`
          : result.outcome === "JOINED"
            ? `${request.playerName} is in the match.`
            : `${request.playerName}'s request was rejected.`,
      );
    } catch (err: any) {
      setActionError(err?.message || "Please try again.");
    } finally {
      setProcessingRequestId(null);
      void loadData(true);
    }
  };

  return (
    <ThemedScreen className="flex-1 bg-transparent" edges={["top"]}>
      {/* Modern Athletic Header */}
      <ArenaHeader
        title="Join Requests"
        subtitle="Match Lineup Applications"
        showBack
        fallbackRoute="/captain/dashboard"
        onBack={() => {
          if (router.canGoBack()) {
            router.back();
          } else {
            router.replace("/captain/dashboard");
          }
        }}
      />

      <ThemedScroll
        kind="venues"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 56 }}
      >
        {/* Banner */}
        <View className="px-4 pt-3">
          <View className="h-16 w-full rounded-2xl overflow-hidden border border-white/[0.08] relative bg-[#141518]/25">
            <Image
              source={IMAGES.arenaTeam}
              className="w-full h-full opacity-30"
              resizeMode="cover"
            />
            <View className="absolute inset-0 px-4 py-2.5 flex-row items-center justify-between bg-gradient-to-r from-[#0C0D0E]/80 to-transparent">
              <View>
                <Text className="text-[#5C616A] text-[10px] font-mono uppercase tracking-widest font-bold">
                  Team Lineup
                </Text>
                <Text
                  numberOfLines={1}
                  className="text-[#FFFFFF] text-sm font-black uppercase tracking-tight"
                >
                  {captainProfile.teamName?.trim() || "Team Captain"}
                </Text>
              </View>
              <ArenaBadge
                label={`${ownedFixtures.length} FIXTURE${ownedFixtures.length > 1 ? "S" : ""}`}
                variant="olive"
                size="sm"
              />
            </View>
          </View>
        </View>

        {/* Page Title & Context */}
        <View className="px-4 pt-3 pb-1">
          <Text className="text-[#FFFFFF] text-xl font-black uppercase tracking-tight">
            Join Requests
          </Text>
          <Text className="text-[#A0A5AD] text-xs leading-4 mt-0.5">
            Approve players, or invite back someone you turned down before.
          </Text>
        </View>

        {/* Action Error Message Banner */}
        {actionError && (
          <View className="mx-4 mt-3 p-3 bg-[#F4A261]/10 border border-[#F4A261]/30 rounded-xl flex-row items-center">
            <Ionicons name="alert-circle" size={16} color="#F4A261" />
            <Text className="text-[#F4A261] text-xs font-bold ml-2 flex-1">
              {actionError}
            </Text>
          </View>
        )}

        {notice && (
          <Text
            accessibilityRole="alert"
            className="text-[#22C55E] text-sm mx-4 mt-3"
          >
            {notice}
          </Text>
        )}

        <View className="px-4 mt-3 flex-row flex-wrap" style={{ gap: 8 }}>
          {REQUEST_FILTERS.map(({ key, label }) => {
            const selected = activeFilter === key;
            return (
              <Pressable
                key={key}
                onPress={() => setActiveFilter(key)}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                accessibilityLabel={`${label}, ${counts[key]}`}
                className={`min-h-[44px] px-4 rounded-full border flex-row items-center ${
                  selected
                    ? "bg-[#E85D26] border-[#E85D26]"
                    : "bg-[#141518]/25 border-white/[0.12]"
                }`}
              >
                <Text
                  style={{ color: selected ? "#0C0D0E" : "#FFFFFF" }}
                  className="text-sm font-semibold"
                >
                  {label} {counts[key]}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {activeFilter === "spam" ? (
          <Text className="text-[#A0A5AD] text-xs px-4 mt-3 leading-5">
            Requests after a player's third for the same match. You are not
            notified about these.
          </Text>
        ) : null}

        {/* REQUESTS LIST SECTION */}
        <View className="px-4 mt-5">
          <View className="flex-row items-center justify-between mb-2">
            <Text className="text-[#A0A5AD] text-xs font-mono uppercase tracking-wider font-bold">
              Candidate Applications
            </Text>
            <Text className="text-[#5C616A] text-[10px] font-mono">
              {displayedRequests.length} of {requests.length} Shown
            </Text>
          </View>

          {/* ASYNC STATES: LOADING / ERROR / EMPTY / LIST */}
          {isLoading ? (
            <View className="bg-[#141518]/25 rounded-2xl p-8 border border-white/[0.08] items-center justify-center">
              <ActivityIndicator size="small" color="#E85D26" />
              <Text className="text-[#A0A5AD] text-xs font-mono uppercase tracking-wider mt-3">
                Syncing Join Requests...
              </Text>
            </View>
          ) : error ? (
            <View className="bg-[#141518]/25 rounded-2xl p-6 border border-[#F4A261]/30 items-center">
              <View className="w-12 h-12 rounded-full bg-[#F4A261]/10 border border-[#F4A261]/30 items-center justify-center mb-3">
                <Ionicons
                  name="cloud-offline-outline"
                  size={24}
                  color="#F4A261"
                />
              </View>
              <Text className="text-[#FFFFFF] text-sm font-black uppercase tracking-tight text-center">
                Failed to Load Requests
              </Text>
              <Text className="text-[#A0A5AD] text-xs font-medium text-center mt-1.5 leading-5 max-w-[260px]">
                {error}
              </Text>
              <View className="w-full mt-5">
                <Pressable
                  onPress={() => void loadData()}
                  accessibilityRole="button"
                  accessibilityLabel="Retry Loading Requests"
                  className="w-full bg-[#E85D26] rounded-xl py-3 items-center justify-center active:opacity-90"
                >
                  <Text className="text-[#0C0D0E] text-xs font-black uppercase tracking-wider">
                    Retry
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : displayedRequests.length === 0 ? (
            <View className="bg-[#141518]/25 rounded-2xl p-8 border border-white/[0.08] items-center">
              <View className="w-12 h-12 rounded-full bg-[#1B1D22] border border-white/[0.08] items-center justify-center mb-3">
                <Ionicons name="people-outline" size={24} color="#A0A5AD" />
              </View>
              <Text className="text-[#FFFFFF] text-sm font-black uppercase tracking-tight text-center">
                Nothing here
              </Text>
              <Text className="text-[#A0A5AD] text-xs font-medium text-center mt-1.5 leading-5 max-w-[260px]">
                {activeFilter === "pending"
                  ? "New requests for your matches appear here."
                  : "No requests with this status."}
              </Text>
            </View>
          ) : (
            displayedRequests.map((request) => (
              <CaptainRequestRow
                key={request.id}
                request={request}
                match={fixturesMap.get(request.matchId)}
                busy={processingRequestId !== null}
                onApprove={() => decide(request, "ACCEPT")}
                onReject={() => decide(request, "REJECT")}
              />
            ))
          )}
        </View>
      </ThemedScroll>

    </ThemedScreen>
  );
}
