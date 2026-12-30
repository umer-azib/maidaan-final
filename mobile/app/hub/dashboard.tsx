import { realPhone } from "../../utils/realPhone";
import { useRoleScreen } from "../../utils/useRoleScreen";
import { ArtworkScrollView as ThemedScroll } from "../../components/ui/Artwork";
import { ThemedScreen } from "../../components/ui/ThemedScreen";
import React, { useState, useCallback } from "react";
import {
  View,
  Text,
  Pressable,
  ActivityIndicator,
  RefreshControl,
} from "../../components/theme/Primitives";

import { router, useFocusEffect } from "expo-router";
import { Ionicons, MaterialCommunityIcons } from "../../components/theme/Icons";
import { ArenaHeader } from "../../components/ui/ArenaHeader";
import { NotificationBell } from "../../components/notifications/NotificationBell";
import { ArenaBadge } from "../../components/ui/ArenaBadge";
import { PrimaryButton } from "../../components/ui/PrimaryButton";
import { useAuthStore } from "../../store/useAuthStore";
import { HubDashboardSummary, HubCourt, Sport } from "../../types";
import { VenueSwitcher } from "../../components/venues/VenueSwitcher";
import { ApprovalBadge } from "../../components/venues/ApprovalBadge";
import type { SetupStep, VenueSetup } from "../../types/venue";
import { venueService } from "../../services/venueService";
import { hubCourtService } from "../../services/hubCourtService";

const SPORT_META: Record<
  Sport,
  { label: string; icon: "soccer" | "cricket" | "tennis" | "badminton" }
> = {
  football: { label: "Football", icon: "soccer" },
  cricket: { label: "Cricket", icon: "cricket" },
  padel: { label: "Padel", icon: "tennis" },
  badminton: { label: "Badminton", icon: "badminton" },
};

const COURT_LABELS: Record<HubCourt["status"], string> = { AVAILABLE: "Available", LIMITED: "Limited", UNAVAILABLE: "Unavailable" };
const COURT_COLORS: Record<HubCourt["status"], string> = { AVAILABLE: "#22C55E", LIMITED: "#EAB308", UNAVAILABLE: "#A0A5AD" };
const openSetup = (step: SetupStep) => router.push({ pathname: "/hub/profile", params: { step } });

export default function HubDashboardScreen() {
  const { hubOwnerProfile } = useAuthStore();

  const isHubOwner = useRoleScreen("HUB_OWNER");

  const [summary, setSummary] = useState<HubDashboardSummary | null>(null);
  const [courts, setCourts] = useState<HubCourt[]>([]);
  const [setup, setSetup] = useState<VenueSetup | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isMountedRef = React.useRef(true);

  // After switching venues, a slower answer for the previous one must not replace it.
  const latestLoad = React.useRef(0);
  const fetchDashboardData = useCallback(async (isPullToRefresh = false) => {
    const order = ++latestLoad.current;
    try {
      if (!isPullToRefresh) {
        setLoading(true);
      }
      setErrorMessage(null);

      const [summaryData, courtsData, setupData] = await Promise.all([
        hubCourtService.getDashboardSummary(),
        hubCourtService.getCourts(),
        venueService.setup(),
      ]);

      if (isMountedRef.current && order === latestLoad.current) {
        setSummary(summaryData);
        setCourts(courtsData);
        setSetup(setupData);
      }
    } catch (err: any) {
      if (isMountedRef.current) {
        setErrorMessage(err?.message || "Failed to load hub dashboard data.");
      }
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      isMountedRef.current = true;
      fetchDashboardData();
      return () => {
        isMountedRef.current = false;
      };
    }, [fetchDashboardData]),
  );

  const onRefresh = () => {
    setRefreshing(true);
    fetchDashboardData(true);
  };

  // 1. Authorization Guard
  if (!isHubOwner) {
    return (
      <ThemedScreen className="flex-1 bg-transparent" edges={["top"]}>
        <ArenaHeader
          title="Hub Workspace"
          subtitle="Access Restricted"
          showBack
          fallbackRoute="/(tabs)/profile"
        />
        <View className="flex-1 items-center justify-center px-6">
          <View className="w-16 h-16 rounded-full bg-red-950/40 border border-red-500/20 items-center justify-center mb-4">
            <Ionicons name="lock-closed" size={28} color="#EF4444" />
          </View>
          <Text className="text-white text-lg font-bold mb-2 text-center">
            Hub Owner Capability Required
          </Text>
          <Text className="text-[#8E9298] text-sm text-center mb-6 leading-5">
            You do not currently possess the HUB_OWNER role. Enable Hub Owner
            capability in your profile to operate a sports venue.
          </Text>
          <PrimaryButton
            title="Return to Profile"
            onPress={() => router.replace("/(tabs)/profile")}
          />
        </View>
      </ThemedScreen>
    );
  }

  // 2. Incomplete Setup Guard
  if (!loading && !summary && !hubOwnerProfile) {
    return (
      <ThemedScreen className="flex-1 bg-transparent" edges={["top"]}>
        <ArenaHeader
          title="Hub Workspace"
          subtitle="Setup Incomplete"
          showBack
          fallbackRoute="/(tabs)/profile"
        />
        <View className="flex-1 items-center justify-center px-6">
          <View className="w-16 h-16 rounded-full bg-[#1B1E22] border border-[#2B2F36] items-center justify-center mb-4">
            <Ionicons name="business-outline" size={28} color="#E85D26" />
          </View>
          <Text className="text-white text-lg font-bold mb-2 text-center">
            Register Your Sports Venue
          </Text>
          <Text className="text-[#8E9298] text-sm text-center mb-6 leading-5">
            Complete your hub setup by providing your facility name, sports
            supported, and location.
          </Text>
          <PrimaryButton
            title="Complete Hub Setup"
            onPress={() => router.push("/onboarding/hub-setup")}
          />
        </View>
      </ThemedScreen>
    );
  }

  const hubData =
    summary?.hub ||
    (hubOwnerProfile
      ? {
          id: hubOwnerProfile.userId,
          name: hubOwnerProfile.hubName,
          location: hubOwnerProfile.location,
          contactNumber: hubOwnerProfile.contactNumber || null,
          sports: hubOwnerProfile.sports || [],
          courtCount: hubOwnerProfile.courtsCount || 0,
          isVerified: hubOwnerProfile.isVerified,
        }
      : null);

  const totalCourts = summary?.courts?.total ?? courts.length;
  const availableCourts =
    summary?.courts?.available ??
    courts.filter((c) => c.status === "AVAILABLE").length;
  const limitedCourts =
    summary?.courts?.limited ??
    courts.filter((c) => c.status === "LIMITED").length;
  const unavailableCourts =
    summary?.courts?.unavailable ??
    courts.filter((c) => c.status === "UNAVAILABLE").length;

  return (
    <ThemedScreen className="flex-1 bg-transparent" edges={["top"]}>
      <ArenaHeader
        title="My venues"
        subtitle="Bookings and courts"
        showBack
        fallbackRoute="/(tabs)/profile"
        rightAction={<NotificationBell />}
      />

      <ThemedScroll
        kind="form"
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#E85D26"
            colors={["#E85D26"]}
          />
        }
      >
        {loading && !refreshing ? (
          <View className="py-20 items-center justify-center">
            <ActivityIndicator size="large" color="#E85D26" />
            <Text className="text-[#8E9298] text-xs font-semibold tracking-wider mt-3">
              Loading workspace...
            </Text>
          </View>
        ) : (
          <View className="px-5 pt-3">
            <VenueSwitcher onChange={() => void fetchDashboardData()} />
            {errorMessage && (
              <View className="mb-4 p-3.5 rounded-xl bg-red-950/40 border border-red-500/20 flex-row items-center">
                <Ionicons
                  name="alert-circle-outline"
                  size={18}
                  color="#EF4444"
                />
                <Text className="ml-2 text-red-200 text-xs flex-1">
                  {errorMessage}
                </Text>
              </View>
            )}

            {/* Venue Hero Card */}
            <View className="p-5 rounded-2xl bg-[#141518]/25 border border-white/[0.08] mb-5">
              <View className="flex-row items-start justify-between mb-3">
                <View className="flex-1 pr-3">
                  <Text className="text-white text-xl font-bold tracking-tight">
                    {hubData?.name || "Sports Venue"}
                  </Text>
                  <View className="flex-row items-center mt-1.5">
                    <Ionicons
                      name="location-outline"
                      size={14}
                      color="#8E9298"
                    />
                    <Text className="text-[#8E9298] text-xs ml-1 font-medium">
                      {hubData?.location || "Lahore"}
                    </Text>
                  </View>
                  {realPhone(hubData?.contactNumber) && (
                    <View className="flex-row items-center mt-1">
                      <Ionicons name="call-outline" size={13} color="#8E9298" />
                      <Text className="text-[#8E9298] text-xs ml-1 font-medium">
                        {realPhone(hubData?.contactNumber)}
                      </Text>
                    </View>
                  )}
                </View>

                {setup ? <ApprovalBadge status={setup.status} /> : null}
              </View>

              {/* Supported Sports Chips */}
              <View className="flex-row flex-wrap gap-1.5 pt-2 border-t border-white/[0.06]">
                {(hubData?.sports || []).map((sport: Sport) => {
                  const meta = SPORT_META[sport];
                  return (
                    <View
                      key={sport}
                      className="flex-row items-center px-2.5 py-1 rounded-lg bg-[#1B1E22] border border-white/[0.06]"
                    >
                      <MaterialCommunityIcons
                        name={meta?.icon || "soccer"}
                        size={12}
                        color="#E85D26"
                      />
                      <Text className="text-white/80 text-[11px] font-semibold ml-1 capitalize">
                        {sport}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>

            {setup && (setup.needsApproval || setup.status === "PENDING") ? (
              <View className="p-4 rounded-2xl bg-[#1B1E22] border border-[#E85D26]/20 mb-5" style={{ gap: 10 }}>
                <Text className="text-white text-sm font-bold">
                  {setup.status === "PENDING" ? "Waiting for approval" : setup.missing.length ? "Finish setting up this venue" : "Ready to submit"}
                </Text>
                {setup.note ? <Text className="text-red-200 text-xs">Admin: {setup.note}</Text> : null}
                {setup.missing.map((item) => (
                  <Text key={item.message} className="text-[#A0A5AD] text-xs">• {item.message}</Text>
                ))}
                {setup.status === "PENDING" ? (
                  <Text className="text-[#A0A5AD] text-xs">You will get a notification with the decision.</Text>
                ) : (
                  <PrimaryButton title={setup.missing.length ? "Continue setup" : "Submit for approval"} onPress={() => openSetup("REVIEW")} />
                )}
              </View>
            ) : null}
            <View style={{ gap: 10, marginBottom: 18 }}>
              <PrimaryButton title="VENUE BOOKINGS" onPress={() => router.push("/bookings?scope=owner")} />
              <PrimaryButton title="VENUE CALENDAR" onPress={() => router.push("/hub/courts")} />
              <PrimaryButton title="VENUE SETUP" onPress={() => openSetup("DETAILS")} />
              {setup?.status === "APPROVED" && hubData ? (
                <PrimaryButton title="PREVIEW PUBLIC VENUE" onPress={() => router.push(`/hubs/${hubData.id}`)} />
              ) : null}
            </View>
            {/* Section: Court Availability Breakdown */}
            <View className="mb-5">
              <View className="flex-row flex-wrap gap-2 items-center justify-between mb-3">
                <Text className="text-white text-sm font-bold uppercase tracking-wider">
                  Court Availability
                </Text>
                <Pressable
                  onPress={() => openSetup("COURTS")}
                  className="flex-row items-center"
                >
                  <Text className="text-[#E85D26] text-xs font-semibold mr-1">
                    Manage
                  </Text>
                  <Ionicons name="chevron-forward" size={14} color="#E85D26" />
                </Pressable>
              </View>

              {/* Two boxes a row on phones, so the longest word keeps its line. */}
              <View className="flex-row flex-wrap" style={{ gap: 10 }}>
                {(
                  [
                    ["Total", totalCourts, "#FFFFFF"],
                    ["Available", availableCourts, "#22C55E"],
                    ["Limited", limitedCourts, "#EAB308"],
                    ["Offline", unavailableCourts, "#8E9298"],
                  ] as const
                ).map(([label, count, color]) => (
                  <View key={label} style={{ flexGrow: 1, flexBasis: 125 }} className="p-3.5 rounded-2xl bg-[#141518]/25 border border-white/[0.08] items-center">
                    <Text numberOfLines={1} style={{ color }} className="text-[11px] font-bold uppercase mb-1">{label}</Text>
                    <Text style={{ color }} className="text-xl font-bold">{count}</Text>
                  </View>
                ))}
              </View>
            </View>

            {/* Courts Preview Section */}
            <View className="mb-4">
              <View className="flex-row flex-wrap gap-2 items-center justify-between mb-3">
                <Text className="text-white text-sm font-bold uppercase tracking-wider">
                  Registered Courts
                </Text>
                <Pressable
                  onPress={() => openSetup("COURTS")}
                  className="px-2.5 py-1 rounded-lg bg-[#141518]/25 border border-white/[0.08]"
                >
                  <Text className="text-[#A0A5AD] text-xs font-semibold">
                    + Add Court
                  </Text>
                </Pressable>
              </View>

              {courts.length === 0 ? (
                <View className="p-6 rounded-2xl bg-[#141518]/25 border border-white/[0.08] items-center">
                  <Ionicons name="layers-outline" size={28} color="#4B5563" />
                  <Text className="text-white text-sm font-semibold mt-2">
                    No courts registered
                  </Text>
                  <Text className="text-[#8E9298] text-xs text-center mt-1">
                    Add your court facilities to open them for recreational
                    bookings and fixtures.
                  </Text>
                  <Pressable
                    onPress={() => openSetup("COURTS")}
                    className="mt-4 px-4 py-2 rounded-xl bg-[#E85D26]"
                  >
                    <Text className="text-white text-xs font-bold">
                      Add First Court
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <View className="gap-2.5">
                  {courts.slice(0, 5).map((court) => (
                    <Pressable
                      key={court.id}
                      onPress={() => openSetup("COURTS")}
                      className="p-3.5 rounded-xl bg-[#141518]/25 border border-white/[0.08] flex-row items-center justify-between"
                    >
                      <View className="flex-row items-center flex-1 pr-2">
                        <View className="w-8 h-8 rounded-lg bg-[#1B1E22] items-center justify-center mr-3">
                          <MaterialCommunityIcons
                            name={SPORT_META[court.sport]?.icon || "soccer"}
                            size={16}
                            color="#E85D26"
                          />
                        </View>
                        <View className="flex-1">
                          <Text className="text-white text-xs font-bold">
                            {court.name}
                          </Text>
                          <Text className="text-[#8E9298] text-[10px] capitalize font-medium">
                            {court.sport}
                          </Text>
                        </View>
                      </View>

                      {court.approvalStatus && court.approvalStatus !== "APPROVED" ? (
                        <ApprovalBadge status={court.approvalStatus} />
                      ) : (
                        <Text numberOfLines={1} style={{ flexShrink: 0, color: COURT_COLORS[court.status] }} className="text-[11px] font-bold">
                          {COURT_LABELS[court.status]}
                        </Text>
                      )}
                    </Pressable>
                  ))}
                  {courts.length > 5 && (
                    <Pressable
                      onPress={() => openSetup("COURTS")}
                      className="py-2 items-center"
                    >
                      <Text className="text-[#8E9298] text-xs font-semibold">
                        View all {courts.length} courts →
                      </Text>
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          </View>
        )}
      </ThemedScroll>
    </ThemedScreen>
  );
}
