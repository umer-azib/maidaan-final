import { formatMatchDate } from "../../utils/matchSchedule";
import { ThemedScreen } from "../../components/ui/ThemedScreen";
import {
  ArtworkBackground,
  ArtworkScrollView,
} from "../../components/ui/Artwork";
import React, { useCallback, useState } from "react";
import { View, Text, Pressable, Image } from "../../components/theme/Primitives";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import {
  matchLifecycleService,
  type MyMatch,
} from "../../services/matchLifecycleService";
import { Ionicons, MaterialCommunityIcons } from "../../components/theme/Icons";
import { useAuthStore } from "../../store/useAuthStore";
import { ArenaBadge } from "../../components/ui/ArenaBadge";
import { PrimaryButton } from "../../components/ui/PrimaryButton";
import {GuideButton} from '../../components/guide/AppGuide';
import {AppearanceSettings} from '../../components/theme/AppearanceControls';
import { AmbientGlowOverlay } from "../../components/ui/AmbientCanvas";
import { Sport, SkillLevel, Role, AppMode } from "../../types";

const SPORT_META: Record<
  Sport,
  {
    label: string;
    icon: "cricket" | "badminton" | "tennis" | "soccer";
    color: string;
  }
> = {
  cricket: { label: "Cricket", icon: "cricket", color: "#F4A261" },
  badminton: { label: "Badminton", icon: "badminton", color: "#7FD1AE" },
  padel: { label: "Padel", icon: "tennis", color: "#64B5F6" },
  football: { label: "Football", icon: "soccer", color: "#22C55E" },
};

const SKILL_METAS: Record<
  SkillLevel,
  { label: string; tierBadge: string; tag: string }
> = {
  beginner: {
    label: "Beginner",
    tierBadge: "TIER 1",
    tag: "Grassroots Casual",
  },
  intermediate: {
    label: "Intermediate",
    tierBadge: "TIER 2",
    tag: "Club Regular",
  },
  advanced: { label: "Advanced", tierBadge: "TIER 3", tag: "Premier League" },
};


export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const {
    currentUser,
    playerProfile,
    hubOwnerProfile,
    roles = ["PLAYER"],
    activeMode = "PLAYER",
    setActiveMode,
    logout,
  } = useAuthStore();
  const [recentMatches, setRecentMatches] = useState<MyMatch[]>([]);
  useFocusEffect(
    useCallback(() => {
      matchLifecycleService.myMatches().then(setRecentMatches).catch(() => {});
    }, []),
  );
  const [activeTab, setActiveTab] = useState<"overview" | "history">(
    "overview",
  );

  const handleSignOut = async () => {
    await logout();
    router.replace("/(auth)/login");
  };

  const handleGoToSetup = () => {
    router.push("/onboarding/player-setup");
  };

  const handleSwitchMode = async (targetMode: AppMode) => {
    await setActiveMode(targetMode);
    if (targetMode === "TEAM_CAPTAIN") {
      router.push("/captain/dashboard");
    } else if (targetMode === "HUB_OWNER") {
      if (!hubOwnerProfile) {
        router.push("/onboarding/hub-setup");
      } else {
        router.push("/hub/dashboard");
      }
    } else if (targetMode === "ADMIN") {
      router.push("/admin/dashboard");
    } else {
      router.push("/(tabs)/discover");
    }
  };

  const profileName = currentUser?.name || "Player";
  const profileEmail = currentUser?.email || "";
  const profileRole = currentUser?.role || "PLAYER";
  const userInitials =
    profileName
      .split(" ")
      .filter(Boolean)
      .map((n: string) => n[0])
      .join("")
      .substring(0, 2)
      .toUpperCase() || "P";

  const bookingEntry = (
    <View style={{ margin: 16 }}>
      <PrimaryButton
        title="My venue bookings"
        variant="secondary"
        onPress={() => router.push("/bookings" as any)}
      />
    </View>
  );
  const adminEntry = roles.includes("ADMIN") ? (
    <View style={{ margin: 16 }}>
      <PrimaryButton
        title="Open super-user dashboard"
        onPress={() => router.push("/admin/dashboard")}
      />
    </View>
  ) : null;
  const ownsVenues = roles.includes("HUB_OWNER") && Boolean(hubOwnerProfile);
  // 1. Missing Profile State
  if (!playerProfile) {
    return (
      <ThemedScreen className="flex-1 bg-transparent" edges={["top"]}>
        <AmbientGlowOverlay top={-40} right={-30} size={260} opacity={0.12} />
        <View className="px-5 py-3 flex-row items-center justify-between border-b border-white/[0.08]">
          <Text
            style={{ color: "#FFFFFF" }}
            className="text-white text-base font-bold uppercase tracking-tight"
          >
            {ownsVenues || adminEntry ? "Profile" : "Player Profile"}
          </Text>
        </View>

        <ArtworkScrollView
          kind="profile"
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "center",
            padding: 20,
          }}
          showsVerticalScrollIndicator={false}
        >
          {ownsVenues || adminEntry ? null : bookingEntry}
          {adminEntry}
          <View className="bg-[#141518]/25 rounded-2xl p-5 border border-white/[0.08] shadow-md mb-6">
            <View className="flex-row items-center">
              <View className="w-16 h-16 rounded-full bg-[#1B1D22] items-center justify-center border-2 border-[#E85D26]/50">
                <Text
                  style={{ color: "#E85D26" }}
                  className="text-[#E85D26] text-xl font-bold tracking-wider"
                >
                  {userInitials}
                </Text>
              </View>
              <View className="ml-3.5 flex-1">
                <Text
                  style={{ color: "#FFFFFF" }}
                  className="text-white text-lg font-bold tracking-tight"
                >
                  {profileName}
                </Text>
                <Text
                  style={{ color: "#A0A5AD" }}
                  className="text-[#A0A5AD] text-xs mt-0.5"
                >
                  {profileEmail || "Athlete"}
                </Text>
                {ownsVenues && hubOwnerProfile?.contactNumber ? (
                  <Text style={{ color: "#A0A5AD" }} className="text-xs mt-0.5">
                    Venue owner, {hubOwnerProfile.contactNumber}
                  </Text>
                ) : null}
              </View>
            </View>
          </View>

          {ownsVenues ? (
            <View style={{ gap: 12 }}>
              <PrimaryButton title="Open my venues" onPress={() => void handleSwitchMode("HUB_OWNER")} />
              <PrimaryButton title="Set up a player profile too" variant="secondary" onPress={handleGoToSetup} />
            </View>
          ) : adminEntry ? null : (
          <View className="bg-[#141518]/25 rounded-2xl p-6 border border-white/[0.08] items-center">
            <View className="w-14 h-14 rounded-full bg-[#1B1D22] border border-white/[0.08] items-center justify-center mb-4">
              <Ionicons name="person-outline" size={26} color="#E85D26" />
            </View>
            <Text
              style={{ color: "#FFFFFF" }}
              className="text-white text-xl font-bold tracking-tight text-center"
            >
              Profile Setup Incomplete
            </Text>
            <Text
              style={{ color: "#A0A5AD" }}
              className="text-[#A0A5AD] text-xs text-center mt-2 leading-relaxed max-w-[280px]"
            >
              Complete your player setup to select preferred sports and
              calibrate matchmaking.
            </Text>
            <Pressable
              onPress={handleGoToSetup}
              accessibilityRole="button"
              accessibilityLabel="Complete Player Setup"
              className="w-full min-h-[48px] bg-[#E85D26] rounded-full py-3.5 items-center justify-center active:bg-[#FF723A] shadow-md shadow-[#E85D26]/30 mt-6"
            >
              <Text
                style={{ color: "#FFFFFF" }}
                className="text-white text-xs font-extrabold uppercase tracking-wider"
              >
                Complete Player Setup
              </Text>
            </Pressable>
          </View>
          )}

          <View className="mt-8">
            <Pressable
              onPress={handleSignOut}
              accessibilityRole="button"
              accessibilityLabel="Sign out"
              className="min-h-[48px] flex-row items-center justify-center bg-[#141518]/25 rounded-full py-3.5 border border-[#EF4444]/30 active:bg-[#1B1D22]"
            >
              <Ionicons name="log-out-outline" size={16} color="#EF4444" />
              <Text
                style={{ color: "#EF4444" }}
                className="text-[#EF4444] text-xs font-bold uppercase tracking-wider ml-2"
              >
                Sign Out of Maidaan
              </Text>
            </Pressable>
          </View>
        </ArtworkScrollView>
      </ThemedScreen>
    );
  }

  // 2. Active Profile State
  const primaryLocation = playerProfile.primaryLocation || "Lahore";
  const levelFor = (sport: Sport): SkillLevel | undefined =>
    playerProfile.sportSkills?.[sport] ?? playerProfile.skillLevel;
  const preferredSports: Sport[] = playerProfile.preferredSports || [];
  const mainSport = preferredSports[0];
  const mainLevel = mainSport ? levelFor(mainSport) : undefined;

  const actualMatchesPlayed =
    typeof playerProfile.matchesPlayed === "number"
      ? playerProfile.matchesPlayed
      : 0;

  return (
    <ThemedScreen className="flex-1 bg-transparent" edges={["top"]}>
      {/* Top Header Row with quick navigation actions */}
      <View className="px-5 py-3 flex-row items-center justify-between border-b border-white/[0.08] z-20">
        <Pressable
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace("/(tabs)/discover");
            }
          }}
          accessibilityRole="button"
          accessibilityLabel="Back"
          className="w-10 h-10 rounded-full bg-[#1B1D22] border border-white/[0.08] items-center justify-center active:bg-[#22252B]"
        >
          <Ionicons name="chevron-back" size={20} color="#FFFFFF" />
        </Pressable>

        <Text
          style={{ color: "#FFFFFF" }}
          className="text-white text-base font-bold tracking-tight uppercase"
        >
          Player Profile
        </Text>

        <Pressable
          onPress={() => router.push("/notifications")}
          accessibilityRole="button"
          accessibilityLabel="Notifications"
          className="w-10 h-10 rounded-full bg-[#1B1D22] border border-white/[0.08] items-center justify-center active:bg-[#22252B]"
        >
          <Ionicons name="notifications-outline" size={18} color="#FFFFFF" />
        </Pressable>
      </View>

      <ArtworkScrollView
        kind="profile"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingBottom: Math.max(insets.bottom, 16) + 40,
        }}
        className="flex-1"
      >
        <GuideButton />
        <AppearanceSettings />
        {/* Subtle Ambient Stadium Bloom */}
        <View style={{ height: 170, marginBottom: -30, overflow: "hidden" }}>
          <ArtworkBackground kind="profile" dim={0.2} />
        </View>

        {/* BENCHMARK PHONE 4 COMPOSITION: Centered Athlete Avatar & Identity */}
        <View className="items-center pt-6 pb-4 px-5">
          {/* Avatar with Solar Orange glowing ring */}
          <View className="w-20 h-20 rounded-full bg-[#1B1D22] border-2 border-[#E85D26]/50 items-center justify-center shadow-lg shadow-[#E85D26]/20 relative mb-3">
            {playerProfile.avatarUrl ? (
              <Image
                source={{ uri: playerProfile.avatarUrl }}
                accessibilityLabel="Profile photo"
                style={{ width: 76, height: 76, borderRadius: 38 }}
              />
            ) : (
              <Text
                style={{ color: "#FFFFFF" }}
                className="text-white text-2xl font-black tracking-wider"
              >
                {userInitials}
              </Text>
            )}
            <View className="absolute bottom-0 right-0 w-6 h-6 rounded-full bg-[#E85D26] border-2 border-[#0C0D0E] items-center justify-center">
              <Ionicons name="checkmark" size={12} color="#FFFFFF" />
            </View>
          </View>

          {/* Full Athlete Name */}
          <Text
            style={{ color: "#FFFFFF" }}
            className="text-white text-2xl font-black uppercase tracking-tight text-center"
          >
            {profileName}
          </Text>

          {/* Role & Location Badge */}
          <View className="flex-row items-center mt-1.5 px-3 py-1 rounded-full bg-[#141518]/25 border border-white/[0.08]">
            <Ionicons name="location-sharp" size={11} color="#E85D26" />
            <Text
              style={{ color: "#A0A5AD" }}
              className="text-[#A0A5AD] text-xs font-medium ml-1"
            >
              {primaryLocation} •{" "}
              {profileRole === "PLAYER" ? "Player" : profileRole}
            </Text>
          </View>

          <Text style={{ color: "#A0A5AD", marginTop: 8 }}>{profileEmail}</Text>
          <Text style={{ color: "#A0A5AD", marginTop: 4 }}>
            {playerProfile.phone || "Add your phone number"}
          </Text>
          <View style={{ marginTop: 12, width: "100%" }}>
            <PrimaryButton
              title="Edit profile & skill levels"
              variant="secondary"
              onPress={() => router.push("/onboarding/player-setup")}
            />
          </View>

          {/* Active Mode Switcher Pill Bar (Multi-Role Support) */}
          <Text className="text-[#5C616A] text-[10px] font-bold uppercase tracking-wider mt-4 mb-2 text-center">
            ACTIVE MODE
          </Text>
          <View
            className="flex-row items-center justify-center flex-wrap"
            style={{ gap: 8 }}
          >
            {roles.map((r: Role) => {
              const isActive = activeMode === r;
              const roleLabels: Record<Role, string> = {
                PLAYER: "Player",
                TEAM_CAPTAIN: "Captain",
                HUB_OWNER: "Ground Owner",
                ADMIN: "Admin",
              };
              return (
                <Pressable
                  key={r}
                  onPress={() => handleSwitchMode(r as AppMode)}
                  accessibilityRole="button"
                  accessibilityLabel={`Switch to ${roleLabels[r] || r} mode`}
                  className={`px-3.5 py-1.5 rounded-full flex-row items-center border ${
                    isActive
                      ? "bg-[#E85D26] border-[#E85D26]"
                      : "bg-[#141518]/25 border-white/[0.12] active:bg-[#1B1D22]"
                  }`}
                >
                  <View
                    className={`w-1.5 h-1.5 rounded-full mr-1.5 ${
                      isActive ? "bg-[#0C0D0E]" : "bg-[#A0A5AD]"
                    }`}
                  />
                  <Text
                    style={{ color: isActive ? "#0C0D0E" : "#FFFFFF" }}
                    className="text-xs font-bold uppercase tracking-wider"
                  >
                    {roleLabels[r] || r}
                  </Text>
                  {isActive && (
                    <Text
                      style={{ color: "#0C0D0E" }}
                      className="text-[9px] font-black uppercase tracking-wider ml-1"
                    >
                      (Active)
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* BENCHMARK PHONE 4 STAT FEATURE BLOCK (100% Honest Domain Data) */}
        <View className="px-5 mt-2">
          <View className="bg-[#141518]/25 rounded-2xl p-5 border border-white/[0.08] shadow-md">
            <View className="flex-row items-center justify-between">
              {/* Primary Circular Metric: Matches Played */}
              <View className="items-center justify-center mr-4">
                <View className="w-24 h-24 rounded-full border-4 border-[#E85D26] bg-[#101214] items-center justify-center shadow-md shadow-[#E85D26]/30">
                  <Text
                    style={{ color: "#FFFFFF" }}
                    className="text-white text-3xl font-black tracking-tight"
                  >
                    {actualMatchesPlayed}
                  </Text>
                  <Text
                    style={{ color: "#5C616A" }}
                    className="text-[#5C616A] text-[9px] font-bold uppercase tracking-wider -mt-0.5"
                  >
                    Matches
                  </Text>
                </View>
              </View>

              {/* Supporting Honest Metrics Grid */}
              <View className="flex-1 space-y-3">
                {/* Metric 1: Skill Tier */}
                <View className="flex-row items-center justify-between pb-2 border-b border-white/[0.06]">
                  <Text
                    style={{ color: "#5C616A" }}
                    className="text-[#5C616A] text-[11px] font-bold uppercase tracking-wider"
                  >
                    Main Sport
                  </Text>
                  <View className="flex-row items-center">
                    <Text
                      style={{ color: "#FFFFFF" }}
                      className="text-white text-xs font-bold mr-1.5"
                    >
                      {mainSport ? SPORT_META[mainSport].label : "Not set"}
                    </Text>
                  </View>
                </View>

                {/* Metric 2: Active Disciplines */}
                <View className="flex-row items-center justify-between pb-2 border-b border-white/[0.06]">
                  <Text
                    style={{ color: "#5C616A" }}
                    className="text-[#5C616A] text-[11px] font-bold uppercase tracking-wider"
                  >
                    Disciplines
                  </Text>
                  <Text
                    style={{ color: "#E85D26" }}
                    className="text-[#E85D26] text-xs font-bold"
                  >
                    {preferredSports.length}/4 Active
                  </Text>
                </View>

                {/* Metric 3: Home Circuit */}
                <View className="flex-row items-center justify-between">
                  <Text
                    style={{ color: "#5C616A" }}
                    className="text-[#5C616A] text-[11px] font-bold uppercase tracking-wider"
                  >
                    Circuit
                  </Text>
                  <Text
                    style={{ color: "#FFFFFF" }}
                    className="text-white text-xs font-medium"
                  >
                    Lahore Local
                  </Text>
                </View>
              </View>
            </View>
          </View>
        </View>

        {/* REGISTERED SPORTS DISCIPLINES */}
        <View className="px-5 mt-5">
          <View className="flex-row items-center justify-between mb-2">
            <Text
              style={{ color: "#FFFFFF" }}
              className="text-white text-xs font-bold uppercase tracking-wider"
            >
              Preferred Sports
            </Text>
            <Text
              style={{ color: "#5C616A" }}
              className="text-[#5C616A] text-xs font-semibold"
            >
              {preferredSports.length} Selected
            </Text>
          </View>

          <View className="flex-row flex-wrap gap-2">
            {preferredSports.map((sport) => {
              const meta = SPORT_META[sport] || {
                label: sport,
                icon: "soccer" as const,
                color: "#E85D26",
              };
              return (
                <View
                  key={sport}
                  className="flex-row items-center bg-[#141518]/25 rounded-xl px-3.5 py-2.5 border border-white/[0.08]"
                >
                  <MaterialCommunityIcons
                    name={meta.icon}
                    size={16}
                    color="#E85D26"
                  />
                  <Text
                    style={{ color: "#FFFFFF" }}
                    className="text-white text-xs font-bold uppercase tracking-wide ml-2"
                  >
                    {meta.label}
                  </Text>
                  <Text
                    style={{ color: "#E85D26" }}
                    className="text-[#E85D26] text-xs font-semibold ml-2"
                  >
                    {SKILL_METAS[levelFor(sport) as SkillLevel]?.label ?? "Level not set"}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>

        {/* SECTION TOGGLE: PROFILE / RECENT MATCHES */}
        <View className="px-5 mt-5">
          <View className="flex-row bg-[#101214] p-1 rounded-xl border border-white/[0.06]">
            <Pressable
              onPress={() => setActiveTab("overview")}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === "overview" }}
              className={`flex-1 py-2 items-center rounded-lg min-h-[44px] justify-center ${
                activeTab === "overview"
                  ? "bg-[#1B1D22] border border-white/[0.08] shadow-sm"
                  : "bg-transparent"
              }`}
            >
              <Text
                style={{
                  color: activeTab === "overview" ? "#E85D26" : "#5C616A",
                }}
                className={`text-xs font-bold uppercase tracking-wider ${
                  activeTab === "overview" ? "text-[#E85D26]" : "text-[#5C616A]"
                }`}
              >
                Tactical Profile
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setActiveTab("history")}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === "history" }}
              className={`flex-1 py-2 items-center rounded-lg min-h-[44px] justify-center ${
                activeTab === "history"
                  ? "bg-[#1B1D22] border border-white/[0.08] shadow-sm"
                  : "bg-transparent"
              }`}
            >
              <Text
                style={{
                  color: activeTab === "history" ? "#E85D26" : "#5C616A",
                }}
                className={`text-xs font-bold uppercase tracking-wider ${
                  activeTab === "history" ? "text-[#E85D26]" : "text-[#5C616A]"
                }`}
              >
                Recent Matches
              </Text>
            </Pressable>
          </View>
        </View>

        {/* TAB CONTENT: TACTICAL PROFILE OR RECENT MATCHES */}
        {activeTab === "overview" ? (
          <View className="px-5 mt-4 space-y-3">
            <View className="bg-[#141518]/25 rounded-2xl p-4 border border-white/[0.08] shadow-sm">
              <View className="flex-row items-center justify-between mb-2">
                <Text
                  style={{ color: "#FFFFFF" }}
                  className="text-white text-xs font-bold uppercase tracking-wider"
                >
                  Tactical Summary
                </Text>
                {mainLevel ? (
                  <ArenaBadge
                    label={SKILL_METAS[mainLevel].label}
                    variant="accent"
                    size="sm"
                  />
                ) : null}
              </View>
              <Text
                style={{ color: "#A0A5AD" }}
                className="text-[#A0A5AD] text-sm leading-relaxed font-normal"
              >
                {playerProfile.bio ||
                  `Active recreational ${preferredSports.map((s) => SPORT_META[s]?.label || s).join(", ")} player competing across the ${primaryLocation} area.`}
              </Text>
            </View>
          </View>
        ) : (
          /* BENCHMARK PHONE 4 STYLE RECENT MATCHES ROWS */
          <View className="px-5 mt-4">
            <View className="flex-row items-center justify-between mb-2.5">
              <Text
                style={{ color: "#FFFFFF" }}
                className="text-white text-xs font-bold uppercase tracking-wider"
              >
                Recent Matches
              </Text>
              <Text
                style={{ color: "#5C616A" }}
                className="text-[#5C616A] text-xs font-semibold"
              >
                Match History
              </Text>
            </View>

            <View style={{ gap: 10 }}>
              {recentMatches.map((match) => (
                <Pressable
                  key={match.id}
                  onPress={() => router.push(`/match/${match.id}`)}
                  accessibilityRole="button"
                  className="p-4 bg-[#141518]/25 rounded-2xl border border-white/[0.08]"
                >
                  <Text style={{ color: "#FFFFFF" }} className="text-sm font-semibold">
                    {match.title}
                  </Text>
                  <Text style={{ color: "#A0A5AD" }} className="text-xs mt-1">
                    {SPORT_META[match.sport]?.label} at {match.venueName}, {formatMatchDate(match.date)}.{" "}
                    {match.status === "COMPLETED"
                      ? "Completed"
                      : match.status === "CANCELLED"
                        ? "Cancelled"
                        : match.started
                          ? "Started"
                          : "Upcoming"}
                  </Text>
                </Pressable>
              ))}
              {recentMatches.length === 0 ? (
                <View className="py-8 items-center justify-center bg-[#141518]/25 rounded-2xl border border-white/[0.08] px-4">
                  <Ionicons name="football-outline" size={32} color="#5C616A" />
                  <Text
                    style={{ color: "#FFFFFF" }}
                    className="text-white text-sm font-semibold mt-2"
                  >
                    No matches yet
                  </Text>
                  <Text
                    style={{ color: "#A0A5AD" }}
                    className="text-[#A0A5AD] text-xs text-center mt-1"
                  >
                    Matches you join appear here.
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        )}

        {/* ACCOUNT CAPABILITIES (Unlock Captain or Ground Owner) */}
        {(!roles.includes("TEAM_CAPTAIN") || !roles.includes("HUB_OWNER")) && (
          <View className="px-5 mt-6">
            <Text
              style={{ color: "#FFFFFF" }}
              className="text-white text-xs font-bold uppercase tracking-wider mb-2.5"
            >
              Account Capabilities
            </Text>

            <View style={{ gap: 10 }}>
              {!roles.includes("TEAM_CAPTAIN") && (
                <View className="bg-[#141518]/25 rounded-2xl p-4 border border-white/[0.08]">
                  <View className="flex-row items-center">
                    <View className="w-10 h-10 rounded-xl bg-[#E85D26]/15 items-center justify-center border border-[#E85D26]/30">
                      <Ionicons
                        name="shield-checkmark"
                        size={20}
                        color="#E85D26"
                      />
                    </View>
                    <View className="ml-3 flex-1">
                      <Text
                        style={{ color: "#FFFFFF" }}
                        className="text-white text-sm font-bold"
                      >
                        Become a Team Captain
                      </Text>
                      <Text
                        style={{ color: "#A0A5AD" }}
                        className="text-[#A0A5AD] text-xs font-normal mt-0.5 leading-snug"
                      >
                        Create matches, recruit players, and manage squad
                        rosters under your account.
                      </Text>
                    </View>
                  </View>
                  <Pressable
                    onPress={() => router.push("/onboarding/captain-setup")}
                    accessibilityRole="button"
                    accessibilityLabel="Activate Captain Mode"
                    className="mt-3.5 py-2.5 rounded-xl bg-[#1B1D22] border border-[#E85D26]/40 items-center justify-center active:bg-[#22252B]"
                  >
                    <Text
                      style={{ color: "#E85D26" }}
                      className="text-[#E85D26] text-xs font-bold uppercase tracking-wider"
                    >
                      Activate Captain Mode
                    </Text>
                  </Pressable>
                </View>
              )}

              {!roles.includes("HUB_OWNER") && (
                <View className="bg-[#141518]/25 rounded-2xl p-4 border border-white/[0.08]">
                  <View className="flex-row items-center">
                    <View className="w-10 h-10 rounded-xl bg-[#22C55E]/15 items-center justify-center border border-[#22C55E]/30">
                      <Ionicons name="business" size={20} color="#22C55E" />
                    </View>
                    <View className="ml-3 flex-1">
                      <Text
                        style={{ color: "#FFFFFF" }}
                        className="text-white text-sm font-bold"
                      >
                        Register a Sports Venue
                      </Text>
                      <Text
                        style={{ color: "#A0A5AD" }}
                        className="text-[#A0A5AD] text-xs font-normal mt-0.5 leading-snug"
                      >
                        List your facility courts, host tournaments, and manage
                        venue bookings.
                      </Text>
                    </View>
                  </View>
                  <Pressable
                    onPress={() => router.push("/onboarding/hub-setup")}
                    accessibilityRole="button"
                    accessibilityLabel="Register Venue as Ground Owner"
                    className="mt-3.5 py-2.5 rounded-xl bg-[#1B1D22] border border-[#22C55E]/40 items-center justify-center active:bg-[#22252B]"
                  >
                    <Text
                      style={{ color: "#22C55E" }}
                      className="text-[#22C55E] text-xs font-bold uppercase tracking-wider"
                    >
                      Register Sports Venue
                    </Text>
                  </Pressable>
                </View>
              )}
            </View>
          </View>
        )}

        {/* QUICK NAVIGATION BRIDGES (44px+ touch targets) */}
        <View className="px-5 mt-6">
          <Text
            style={{ color: "#FFFFFF" }}
            className="text-white text-xs font-bold uppercase tracking-wider mb-2.5"
          >
            Quick Actions
          </Text>

          <View style={{ gap: 10 }}>
            <Pressable
              onPress={() => router.push("/notifications")}
              accessibilityRole="button"
              accessibilityLabel="Notifications"
              className="min-h-[50px] flex-row items-center justify-between bg-[#141518]/25 rounded-2xl p-3.5 border border-white/[0.08] active:bg-[#1B1D22]"
            >
              <View className="flex-row items-center">
                <View className="w-9 h-9 rounded-xl bg-[#1B1D22] items-center justify-center border border-white/[0.08]">
                  <Ionicons
                    name="notifications-outline"
                    size={18}
                    color="#FFFFFF"
                  />
                </View>
                <View className="ml-3">
                  <Text
                    style={{ color: "#FFFFFF" }}
                    className="text-white text-sm font-semibold"
                  >
                    Notifications
                  </Text>
                  <Text
                    style={{ color: "#5C616A" }}
                    className="text-[#5C616A] text-xs font-normal"
                  >
                    Match invitations and slot confirmations
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#A0A5AD" />
            </Pressable>

            <Pressable
              onPress={() => router.push("/(tabs)/coach")}
              accessibilityRole="button"
              accessibilityLabel="AI Coach"
              className="min-h-[50px] flex-row items-center justify-between bg-[#141518]/25 rounded-2xl p-3.5 border border-white/[0.08] active:bg-[#1B1D22]"
            >
              <View className="flex-row items-center">
                <View className="w-9 h-9 rounded-xl bg-[#E85D26]/15 items-center justify-center border border-[#E85D26]/30">
                  <Ionicons name="fitness" size={18} color="#E85D26" />
                </View>
                <View className="ml-3">
                  <Text
                    style={{ color: "#FFFFFF" }}
                    className="text-white text-sm font-semibold"
                  >
                    AI Coach
                  </Text>
                  <Text
                    style={{ color: "#5C616A" }}
                    className="text-[#5C616A] text-xs font-normal"
                  >
                    Tactical drills and mechanical breakdowns
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#A0A5AD" />
            </Pressable>
          </View>
        </View>

        {/* ACCOUNT SESSION MANAGEMENT (44px+ touch target) */}
        <View className="px-5 mt-8">
          <Pressable
            onPress={handleSignOut}
            accessibilityRole="button"
            accessibilityLabel="Sign Out of Maidaan"
            className="min-h-[48px] flex-row items-center justify-center bg-[#141518]/25 rounded-full py-3.5 border border-[#EF4444]/30 active:bg-[#1B1D22]"
          >
            <Ionicons name="log-out-outline" size={16} color="#EF4444" />
            <Text
              style={{ color: "#EF4444" }}
              className="text-[#EF4444] text-xs font-bold uppercase tracking-wider ml-2"
            >
              Sign Out of Maidaan
            </Text>
          </Pressable>
        </View>
        {bookingEntry}
        {adminEntry}
      </ArtworkScrollView>
    </ThemedScreen>
  );
}
