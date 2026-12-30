import { hoursLabel } from "../../utils/venueCalendar";
import { formatMatchWhen } from "../../utils/matchSchedule";
import { ArtworkScrollView as ThemedScroll } from "../../components/ui/Artwork";
import { ThemedScreen } from "../../components/ui/ThemedScreen";
import React, { useState } from "react";
import {
  View,
  Text,
  Pressable,
  Image,
  ActivityIndicator,
  StyleSheet,
  Platform,
} from "../../components/theme/Primitives";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, router, Link } from "expo-router";
import { Ionicons, MaterialCommunityIcons } from "../../components/theme/Icons";
import { IMAGES } from "../../constants/images";
import { MatchSlotItem } from "../../constants/matches";
import { useAuthStore } from "../../store/useAuthStore";
import { Sport } from "../../types";
import { weatherService, WeatherOutlook } from "../../services/weatherService";
import { WeatherOutlookCard } from "../../components/ui/WeatherOutlookCard";
import { SpotProgressRing } from "../../components/ui/SpotProgressRing";
import { matchService } from "../../services/matchService";
import {
  matchLifecycleService,
  type MatchState,
  type RosterPlayer,
} from "../../services/matchLifecycleService";
import { MatchActionBar } from "../../components/matches/MatchActionBar";
import { RosterCard } from "../../components/matches/RosterCard";
import { useMatchEvents } from "../../utils/useMatchEvents";
import { AmbientGlowOverlay } from "../../components/ui/AmbientCanvas";
import {MatchVenueCard} from '../../components/venues/MatchVenueCard';
import {venueMapUrl} from '../../utils/venueLocation';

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
      return IMAGES.arenaMatch;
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

export default function MatchDetailsScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const roles = useAuthStore((state) => state.roles);

  const [match, setMatch] = useState<MatchSlotItem | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isNotFound, setIsNotFound] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<MatchState | null>(null);
  const [roster, setRoster] = useState<RosterPlayer[] | null>(null);
  // The bar grows with its message, so the page leaves exactly that much room.
  const [barHeight, setBarHeight] = useState(140);
  const [weather, setWeather] = useState<WeatherOutlook | null>(null);
  const [weatherLoading, setWeatherLoading] = useState<boolean>(false);

  const isMountedRef = React.useRef(true);

  const loadMatch = React.useCallback(async () => {
    if (!id || typeof id !== "string" || !id.trim()) {
      if (isMountedRef.current) {
        setIsLoading(false);
        setIsNotFound(true);
        setError(null);
        setMatch(null);
      }
      return;
    }

    try {
      if (isMountedRef.current) {
        setIsLoading(true);
        setError(null);
        setIsNotFound(false);
      }
      const data = await matchService.getMatchById(id.trim());
      if (isMountedRef.current) {
        if (!data) {
          setIsNotFound(true);
          setMatch(null);
        } else {
          setMatch(data);
          setIsNotFound(false);
        }
      }
    } catch (err: any) {
      if (isMountedRef.current) {
        console.warn("[MatchDetailsScreen] Error loading fixture:", err);
        setError(
          "Unable to load match fixture details. Please check your connection.",
        );
        setMatch(null);
        setIsNotFound(false);
      }
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  }, [id]);

  React.useEffect(() => {
    isMountedRef.current = true;
    loadMatch();
    return () => {
      isMountedRef.current = false;
    };
  }, [loadMatch]);

  const loadState = React.useCallback(async () => {
    if (!id) return;
    try {
      const [nextState, players] = await Promise.all([
        matchLifecycleService.state(id),
        matchLifecycleService.roster(id),
      ]);
      if (!isMountedRef.current) return;
      setState(nextState);
      setRoster(players);
    } catch (err) {
      console.warn("[MatchDetailsScreen] Could not load match state:", err);
    }
  }, [id]);

  useFocusEffect(
    React.useCallback(() => {
      void loadState();
    }, [loadState]),
  );
  useMatchEvents(() => void loadState(), id);

  React.useEffect(() => {
    if (!match) return;
    let isCancelled = false;

    const fetchWeather = async () => {
      try {
        setWeatherLoading(true);
        const data = await weatherService.getWeather({
          area: match.area,
          date: match.date,
          time: match.time,
          sport: match.sport,
        });
        if (!isCancelled) {
          setWeather(data);
        }
      } catch {
        // Non-critical: failure leaves weather as null / fallback
      } finally {
        if (!isCancelled) {
          setWeatherLoading(false);
        }
      }
    };

    fetchWeather();

    return () => {
      isCancelled = true;
    };
  }, [match?.id, match?.area, match?.date, match?.time, match?.sport]);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/discover");
    }
  };

  if (isLoading) {
    return (
      <ThemedScreen
        className="flex-1 bg-[#0C0D0E] items-center justify-center p-6"
        edges={["top", "bottom"]}
      >
        <ActivityIndicator size="large" color="#E85D26" />
        <Text
          style={{ color: "#A0A5AD" }}
          className="text-[#A0A5AD] text-xs font-semibold uppercase tracking-wider mt-4"
        >
          Loading Match Details...
        </Text>
      </ThemedScreen>
    );
  }

  if (error) {
    return (
      <ThemedScreen
        className="flex-1 bg-[#0C0D0E] items-center justify-center p-6"
        edges={["top", "bottom"]}
      >
        <View className="w-16 h-16 rounded-2xl bg-[#EF4444]/15 border border-[#EF4444]/30 items-center justify-center mb-4">
          <Ionicons name="cloud-offline-outline" size={32} color="#EF4444" />
        </View>
        <Text
          style={{ color: "#FFFFFF" }}
          className="text-white text-xl font-bold tracking-tight text-center"
        >
          Failed to Load Match
        </Text>
        <Text
          style={{ color: "#5C616A" }}
          className="text-[#5C616A] text-sm text-center mt-1.5 max-w-[280px]"
        >
          {error}
        </Text>
        <View className="flex-row gap-3 mt-6">
          <Pressable
            onPress={loadMatch}
            accessibilityRole="button"
            className="px-6 py-3 rounded-full bg-[#E85D26] active:scale-[0.98] mr-2"
          >
            <Text
              style={{ color: "#FFFFFF" }}
              className="text-white text-xs font-bold uppercase tracking-wider"
            >
              Retry
            </Text>
          </Pressable>
          <Pressable
            onPress={() => router.replace("/(tabs)/discover")}
            accessibilityRole="button"
            className="px-6 py-3 rounded-full bg-[#141518]/25 border border-white/[0.08] active:scale-[0.98]"
          >
            <Text
              style={{ color: "#FFFFFF" }}
              className="text-white text-xs font-bold uppercase tracking-wider"
            >
              Back to Discover
            </Text>
          </Pressable>
        </View>
      </ThemedScreen>
    );
  }

  if (isNotFound || !match) {
    return (
      <ThemedScreen
        className="flex-1 bg-[#0C0D0E] items-center justify-center p-6"
        edges={["top", "bottom"]}
      >
        <View className="w-16 h-16 rounded-2xl bg-[#141518]/25 border border-white/[0.08] items-center justify-center mb-4">
          <Ionicons name="alert-circle-outline" size={32} color="#A0A5AD" />
        </View>
        <Text
          style={{ color: "#FFFFFF" }}
          className="text-white text-xl font-bold tracking-tight text-center"
        >
          Match Not Found
        </Text>
        <Text
          style={{ color: "#5C616A" }}
          className="text-[#5C616A] text-sm text-center mt-1.5 max-w-[280px]"
        >
          This match is unavailable or may have been removed from the schedule.
        </Text>
        <Pressable
          onPress={() => router.replace("/(tabs)/discover")}
          accessibilityRole="button"
          className="mt-6 px-6 py-3 rounded-full bg-[#E85D26] active:scale-[0.98]"
        >
          <Text
            style={{ color: "#FFFFFF" }}
            className="text-white text-xs font-bold uppercase tracking-wider"
          >
            Back to Discover
          </Text>
        </Pressable>
      </ThemedScreen>
    );
  }

  const slotsOpen = state?.openSlots ?? match.slotsOpen;
  const heroPhoto = getSportPhoto(match.sport);

  return (
    <ThemedScreen className="flex-1 bg-transparent" edges={["top"]}>
      {/* Scrollable Content Area */}
      <ThemedScroll
        kind="venues"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingBottom: barHeight + 24,
        }}
        className="flex-1"
      >
        {/* Cinematic Photographic Hero Section */}
        <View className="relative w-full h-72 bg-[#0C0D0E] overflow-hidden">
          <Image
            source={heroPhoto}
            className="w-full h-full"
            resizeMode="cover"
          />
          {/* Multi-stop Cinematic Vignette */}
          <View style={styles.heroTopVignette} pointerEvents="none" />
          <View style={styles.heroBottomFade} pointerEvents="none" />

          {/* Floating Back Navigation Chevron */}
          <View className="absolute top-3.5 left-5 z-20">
            <Pressable
              onPress={handleBack}
              accessibilityRole="button"
              accessibilityLabel="Back"
              className="w-10 h-10 rounded-full bg-[#1B1D22]/85 border border-white/[0.12] items-center justify-center active:bg-[#20232A] active:scale-95 shadow-md"
            >
              <Ionicons name="chevron-back" size={20} color="#FFFFFF" />
            </Pressable>
          </View>

          {/* Top-Right Sport Tag */}
          <View className="absolute top-3.5 right-5 z-20 items-end gap-2">
            <View className="px-3 py-1 rounded-full bg-[#141518]/90 border border-white/[0.12] flex-row items-center">
              <MaterialCommunityIcons
                name={getSportIcon(match.sport)}
                size={14}
                color="#E85D26"
                style={{ marginRight: 5 }}
              />
              <Text
                style={{ color: "#FFFFFF" }}
                className="text-white text-xs font-bold uppercase tracking-wider"
              >
                {match.sportLabel}
              </Text>
            </View>
          </View>

          {/* Hero Bottom Fixture Title & Location */}
          <View className="absolute bottom-4 left-5 right-5 z-10">
            <Text
              style={{ color: "#E85D26" }}
              className="text-[#E85D26] text-[10px] font-black uppercase tracking-widest mb-1"
            >
              {match.groundName}
            </Text>
            <Text
              numberOfLines={2}
              style={{ color: "#FFFFFF" }}
              className="text-white text-2xl font-black tracking-tight uppercase"
            >
              {match.title}
            </Text>

            <View className="flex-row items-center mt-2 pt-2 border-t border-white/[0.08]">
              <Ionicons name="time-outline" size={13} color="#A0A5AD" />
              <Text
                style={{ color: "#A0A5AD" }}
                className="text-[#A0A5AD] text-xs font-medium ml-1.5"
              >
                {formatMatchWhen(match.date, match.time)}
                {match.durationMinutes ? ` · ${hoursLabel(match.durationMinutes / 60)}` : ""}
              </Text>
              <Text
                style={{ color: "#5C616A" }}
                className="text-[#5C616A] text-xs mx-2"
              >
                •
              </Text>
              <Link href={venueMapUrl(match.groundName, match.area)} target="_blank" rel="noopener noreferrer" asChild>
                <Pressable {...Platform.select({web:{hrefAttrs:{target:'_blank',rel:'noopener noreferrer'}},default:{}})} accessibilityRole="link" accessibilityLabel="View match location on map" className="flex-row items-center flex-1 min-h-[44px]">
              <Ionicons name="location-outline" size={13} color="#E85D26" />
              <Text
                numberOfLines={1}
                style={{ color: "#A0A5AD" }}
                className="text-[#A0A5AD] text-xs font-medium ml-1 flex-1"
              >
                {match.area}
              </Text>
                </Pressable>
              </Link>
            </View>
          </View>
        </View>

        {/* PROMINENT BENCHMARK ELEMENT: Glowing Circular Capacity Ring */}
        <View className="px-5 pt-6 pb-2 items-center">
          <AmbientGlowOverlay top={-20} size={240} opacity={0.14} />

          <View className="items-center justify-center relative">
            <SpotProgressRing
              slotsOpen={slotsOpen}
              totalSlots={match.totalSlots}
              size={124}
              strokeWidth={9}
              displayMode="filled"
              glow={true}
              progressColor="#E85D26"
              trackColor="rgba(255, 255, 255, 0.10)"
            />
          </View>

          <Text
            style={{ color: "#A0A5AD" }}
            className="text-[#A0A5AD] text-xs font-medium mt-3"
          >
            {slotsOpen > 0
              ? `${slotsOpen} open ${slotsOpen === 1 ? "spot" : "spots"}`
              : "No open spots"}
          </Text>
        </View>

        {/* Match Details & Context Cards */}
        <View className="px-5 pt-4 gap-3.5">
          <MatchVenueCard name={match.groundName} area={match.area} />
          {/* Weather Outlook Card */}
          <WeatherOutlookCard
            compact
            weather={weather}
            loading={weatherLoading}
            timeContext={formatMatchWhen(match.date, match.time)}
            sport={match.sport}
          />

          {/* Fixture Host / Organizer Card (Matching Benchmark Phone 2) */}
          <View className="bg-[#141518]/25 border border-white/[0.08] rounded-2xl p-4 flex-row items-center justify-between shadow-sm">
            <View className="flex-row items-center flex-1 mr-3">
              <View className="w-12 h-12 rounded-full bg-[#1B1D22] border border-[#E85D26]/40 items-center justify-center mr-3.5 shadow-sm">
                <Ionicons name="person" size={20} color="#E85D26" />
              </View>

              <View className="flex-1">
                <Text
                  style={{ color: "#5C616A" }}
                  className="text-[#5C616A] text-[10px] font-bold uppercase tracking-wider"
                >
                  Host by
                </Text>
                <Text
                  style={{ color: "#FFFFFF" }}
                  className="text-white text-base font-bold tracking-tight"
                >
                  {match.captainName || "Match host"}
                </Text>
                <Text
                  style={{ color: "#A0A5AD" }}
                  className="text-[#A0A5AD] text-xs font-normal"
                >
                  {match.teamName || "Team captain"}
                </Text>
              </View>
            </View>

            <View className="px-3 py-1 rounded-full bg-[#1B1D22] border border-white/[0.12]">
              <Text
                style={{ color: "#E85D26" }}
                className="text-[#E85D26] text-xs font-bold uppercase tracking-wider"
              >
                Host
              </Text>
            </View>
          </View>

          {/* Tactical Metadata Grid: Format, Skill Level, Fee */}
          <View className="flex-row flex-wrap" style={{ gap: 8 }}>
            {[
              { label: "Format", value: match.format || match.sportLabel, note: match.sportLabel },
              { label: "Skill level", value: match.skillLevel, note: "Suggested" },
              { label: "Match fee", value: match.feePerPlayer || "Free", note: "Per player" },
            ].map((item) => (
              // Each card grows to fit its text and moves to a new line instead of cutting it off.
              <View
                key={item.label}
                style={{ flexGrow: 1, minWidth: 92, maxWidth: "100%" }}
                className="bg-[#141518]/25 border border-white/[0.08] rounded-2xl px-3 py-3.5"
              >
                <Text style={{ color: "#8E9298" }} className="text-[10px] font-bold uppercase tracking-wider">
                  {item.label}
                </Text>
                <Text style={{ color: "#FFFFFF" }} className="text-sm font-bold mt-1">
                  {item.value}
                </Text>
                <Text style={{ color: "#8E9298" }} className="text-[11px] mt-0.5">
                  {item.note}
                </Text>
              </View>
            ))}
          </View>

          <RosterCard
            players={roster}
            openSlots={slotsOpen}
            total={match.totalSlots}
          />

          {/* Fixture Notes */}
          <View className="bg-[#141518]/25 border border-white/[0.08] rounded-2xl p-4 shadow-sm">
            <Text
              style={{ color: "#FFFFFF" }}
              className="text-white text-sm font-bold uppercase tracking-wider mb-2"
            >
              Fixture Notes
            </Text>
            <Text
              style={{ color: "#A0A5AD" }}
              className="text-[#A0A5AD] text-sm font-normal leading-relaxed"
            >
              {match.description ||
                "Standard competitive recreational match on local Lahore circuit."}
            </Text>
          </View>
        </View>
      </ThemedScroll>

      {/* Docked Solar Orange Glowing CTA Bar (Phone 2 Benchmark) */}
      <View
        onLayout={(event) => setBarHeight(event.nativeEvent.layout.height)}
        className="absolute bottom-0 left-0 right-0 bg-[#0C0D0E] border-t border-white/[0.08] px-5 pt-3.5 pb-4 shadow-2xl z-30"
        style={{
          paddingBottom: Math.max(insets.bottom, 16) + 6,
        }}
      >
        <MatchActionBar
          matchId={match.id}
          state={state}
          canPlay={roles.includes("PLAYER")}
          onChanged={loadState}
        />
      </View>
    </ThemedScreen>
  );
}

const styles = StyleSheet.create({
  heroTopVignette: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(12, 13, 14, 0.76)",
  },
  heroBottomFade: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 160,
    backgroundColor: "transparent",
    opacity: 0.98,
  },
});
