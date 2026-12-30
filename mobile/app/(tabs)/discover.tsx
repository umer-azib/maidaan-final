import { ThemedScreen } from "../../components/ui/ThemedScreen";
import { ArtworkHero, ArtworkScrollView } from "../../components/ui/Artwork";
import React, { useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  useWindowDimensions,
} from "../../components/theme/Primitives";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { Ionicons, MaterialCommunityIcons } from "../../components/theme/Icons";
import { MatchFixtureCard } from "../../components/ui/MatchFixtureCard";
import { NotificationBell } from "../../components/notifications/NotificationBell";
import { VenueBrowseCard } from "../../components/venues/VenueBrowseCard";
import { SkeletonCard } from "../../components/ui/SkeletonCard";
import { EmptyState } from "../../components/ui/EmptyState";
import { FormInput } from "../../components/ui/FormInput";
import { SearchBar } from "../../components/ui/SearchBar";
import { MonthPicker } from "../../components/venues/MonthPicker";
import { Card, Choices } from "../../components/venues/VenueUI";
import { addDays, dayLabel, pakistanToday } from "../../utils/venueCalendar";
import { MatchSlotItem } from "../../constants/matches";
import type { SkillLevel, Sport } from "../../types";
import { weatherService, WeatherOutlook } from "../../services/weatherService";
import { WeatherCompactBar } from "../../components/ui/WeatherCompactBar";
import { matchService, type MatchFilters } from "../../services/matchService";
import {GuideButton} from '../../components/guide/AppGuide';
import {AppearanceButton} from '../../components/theme/AppearanceControls';

type SportFilter = "ALL" | "CRICKET" | "BADMINTON" | "PADEL" | "FOOTBALL";

interface SportFilterConfig {
  key: SportFilter;
  label: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
}

const SPORT_FILTERS: SportFilterConfig[] = [
  { key: "ALL", label: "All Sports", icon: "trophy-outline" },
  { key: "CRICKET", label: "Cricket", icon: "cricket" },
  { key: "FOOTBALL", label: "Football", icon: "soccer" },
  { key: "PADEL", label: "Padel", icon: "tennis" },
  { key: "BADMINTON", label: "Badminton", icon: "badminton" },
];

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

interface ExtraFilters {
  date: string | null;
  skill: string;
  area: string;
  spots: string;
}
const ANY = "Any";
const NO_FILTERS: ExtraFilters = { date: null, skill: ANY, area: "", spots: ANY };

export default function DiscoverScreen() {
  const insets = useSafeAreaInsets();
  const wide = useWindowDimensions().width >= 960;
  const [activeSport, setActiveSport] = useState<SportFilter>("ALL");
  const [search, setSearch] = useState("");
  const [extra, setExtra] = useState<ExtraFilters>(NO_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const extraCount = [extra.date, extra.skill !== ANY, extra.area.trim(), extra.spots !== ANY].filter(Boolean).length;
  const isFiltered = Boolean(search.trim()) || extraCount > 0 || activeSport !== "ALL";
  const clearAll = () => {
    setSearch("");
    setExtra(NO_FILTERS);
    setActiveSport("ALL");
  };
  // Typing waits a moment before it asks the server.
  const [typed, setTyped] = useState({ search: "", area: "" });
  React.useEffect(() => {
    const timer = setTimeout(() => setTyped({ search: search.trim(), area: extra.area.trim() }), 300);
    return () => clearTimeout(timer);
  }, [search, extra.area]);
  const filters = React.useMemo<MatchFilters>(
    () => ({
      search: typed.search || undefined,
      area: typed.area || undefined,
      sport: activeSport === "ALL" ? undefined : (activeSport.toLowerCase() as Sport),
      date: extra.date ?? undefined,
      skillLevel: extra.skill === ANY ? undefined : (extra.skill.toLowerCase() as SkillLevel),
      minOpenSlots: extra.spots === ANY ? undefined : parseInt(extra.spots, 10),
    }),
    [typed, activeSport, extra.date, extra.skill, extra.spots],
  );
  const [matches, setMatches] = useState<MatchSlotItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [weather, setWeather] = useState<WeatherOutlook | null>(null);
  const [weatherLoading, setWeatherLoading] = useState<boolean>(false);

  const isMountedRef = React.useRef(true);

  const loadWeather = React.useCallback(async () => {
    try {
      if (isMountedRef.current) setWeatherLoading(true);
      const data = await weatherService.getWeather({
        area: "Lahore",
        sport: activeSport !== "ALL" ? activeSport.toLowerCase() : undefined,
      });
      if (isMountedRef.current) {
        setWeather(data);
      }
    } catch {
      // Non-critical: leaves weather state null, fallback rendered gracefully
    } finally {
      if (isMountedRef.current) {
        setWeatherLoading(false);
      }
    }
  }, [activeSport]);

  const latestLoad = React.useRef(0);
  const loadMatches = React.useCallback(async () => {
    const order = ++latestLoad.current;
    try {
      if (isMountedRef.current) {
        setIsLoading(true);
        setError(null);
      }
      const data = await matchService.getMatches(filters);
      // A slower answer for an earlier search must not replace this one.
      if (isMountedRef.current && order === latestLoad.current) {
        setMatches(data || []);
      }
    } catch (err: any) {
      if (isMountedRef.current && order === latestLoad.current) {
        console.warn("[DiscoverScreen] Failed to load matches:", err);
        setError(
          "Unable to sync match fixtures from server. Please check your connection.",
        );
      }
    } finally {
      if (isMountedRef.current && order === latestLoad.current) {
        setIsLoading(false);
      }
    }
  }, [filters]);

  useFocusEffect(
    React.useCallback(() => {
      isMountedRef.current = true;
      loadMatches();
      return () => {
        isMountedRef.current = false;
      };
    }, [loadMatches]),
  );
  useFocusEffect(
    React.useCallback(() => {
      loadWeather();
    }, [loadWeather]),
  );

  const handleMatchPress = (matchId: string) => {
    if (
      typeof document !== "undefined" &&
      document.activeElement instanceof HTMLElement
    ) {
      document.activeElement.blur();
    }
    router.push(`/match/${matchId}`);
  };

  const handleProfilePress = () => {
    if (
      typeof document !== "undefined" &&
      document.activeElement instanceof HTMLElement
    ) {
      document.activeElement.blur();
    }
    router.push("/(tabs)/profile");
  };

  return (
    <ThemedScreen style={ui.page} edges={["top"]}>
      <ArtworkScrollView
        kind="discover"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          padding: 22,
          paddingBottom: Math.max(insets.bottom, 16) + 30,
          gap: 26,
        }}
      >
        <View style={ui.topbar}>
          <View style={ui.location}>
            <Ionicons name="location-outline" size={16} color="#E85D26" />
            <Text style={ui.locationText}>Lahore, Pakistan</Text>
          </View>
          <View style={ui.actions}>
            <AppearanceButton />
            <GuideButton compact />
            <NotificationBell style={ui.round} />
            <Pressable
              onPress={handleProfilePress}
              accessibilityRole="button"
              accessibilityLabel="My Profile"
              style={ui.round}
            >
              <Ionicons name="person-outline" size={19} color="#E85D26" />
            </Pressable>
          </View>
        </View>
        <ArtworkHero
          kind="discover"
          eyebrow="Make time for your game"
          title="Find your next great game."
          subtitle="Find your people. Get back to playing."
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open Your Assistant"
          onPress={() => router.push("/concierge")}
          style={[ui.concierge, { borderColor: "rgba(232,93,38,0.45)", padding: 18 }]}
        >
          <Ionicons name="sparkles" size={26} color="#E85D26" />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[ui.conciergeTitle, { fontSize: 18 }]}>Your Assistant</Text>
            <Text style={ui.caption}>Find a game, explore venues or ask for help.</Text>
          </View>
          <Ionicons name="arrow-forward" size={20} color="#E85D26" />
        </Pressable>
        <View
          style={{
            flexDirection: wide ? "row" : "column",
            gap: 28,
            alignItems: "stretch",
          }}
        >
          <View style={{ flex: 1, minWidth: 0, gap: 16 }}>
            <View style={ui.headingRow}>
              <Text style={ui.heading}>Matches near you</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Create a match"
                onPress={() => router.push("/captain/create-match")}
                style={[ui.filter, { flexDirection: "row", alignItems: "center", gap: 6 }]}
              >
                <Ionicons name="add" size={16} color="#E85D26" />
                <Text style={ui.filterText}>Create match</Text>
              </Pressable>
            </View>
            <Text style={ui.count}>{isLoading ? 'Loading…' : `${matches.length} ${matches.length === 1 ? 'match' : 'matches'}`}</Text>
            <SearchBar
              value={search}
              onChange={setSearch}
              label="Search matches"
              placeholder="Sport, match, team, captain, venue or area"
            />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: showFilters }}
                onPress={() => setShowFilters((open) => !open)}
                style={[ui.filter, { flexDirection: "row", gap: 6 }]}
              >
                <Ionicons name="options-outline" size={16} color="#E85D26" />
                <Text style={ui.filterText}>{extraCount ? `Filters (${extraCount})` : "Filters"}</Text>
              </Pressable>
              {isFiltered ? (
                <Pressable accessibilityRole="button" onPress={clearAll} style={ui.filter}>
                  <Text style={ui.filterText}>Clear all</Text>
                </Pressable>
              ) : null}
            </View>
            {showFilters ? (
              <Card>
                <Text style={ui.filterText}>{extra.date ? dayLabel(extra.date) : "Any day"}</Text>
                <MonthPicker
                  value={extra.date}
                  today={pakistanToday()}
                  lastDate={addDays(pakistanToday(), 365)}
                  // Tapping the chosen day again shows every day.
                  onChange={(date) => setExtra((e) => ({ ...e, date: e.date === date ? null : date }))}
                />
                <Choices label="Skill level" options={[ANY, "Beginner", "Intermediate", "Advanced"]} value={extra.skill} onChange={(skill) => setExtra((e) => ({ ...e, skill }))} />
                <Choices label="Open spots" options={[ANY, "1 or more", "2 or more", "4 or more"]} value={extra.spots} onChange={(spots) => setExtra((e) => ({ ...e, spots }))} />
                <FormInput label="Area" value={extra.area} placeholder="Gulberg, DHA, Johar Town" onChangeText={(area) => setExtra((e) => ({ ...e, area }))} />
              </Card>
            ) : null}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingBottom: 4 }}
            >
              {SPORT_FILTERS.map((item) => (
                <Pressable
                  key={item.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: activeSport === item.key }}
                  accessibilityLabel={"Filter sport: " + item.label}
                  onPress={() => setActiveSport(item.key)}
                  style={[ui.filter, activeSport === item.key && ui.selected]}
                >
                  <Text
                    style={[
                      ui.filterText,
                      activeSport === item.key && { color: "#0C0D0E" },
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            {isLoading && !matches.length ? (
              <View style={{ gap: 14 }}>
                <SkeletonCard height={170} />
                <SkeletonCard height={170} />
              </View>
            ) : error ? (
              <EmptyState
                title="Failed to Sync Matches"
                description={error}
                actionTitle="Retry Sync"
                onAction={loadMatches}
                iconName="cloud-offline-outline"
              />
            ) : !matches.length ? (
              <EmptyState
                title={isFiltered ? "No Matches Found" : "No Upcoming Matches"}
                description={
                  isFiltered
                    ? "No upcoming match fits this search. Try fewer words or another day, or create the match yourself."
                    : "No captain has scheduled a match yet. New matches appear here as soon as they are created."
                }
                actionTitle={isFiltered ? "Clear Search and Filters" : "Refresh"}
                onAction={isFiltered ? clearAll : loadMatches}
                iconName={isFiltered ? "filter-outline" : "calendar-outline"}
              />
            ) : (
              matches.map((m, index) => (
                <MatchFixtureCard
                  key={m.id}
                  title={m.title}
                  sport={m.sportLabel}
                  sportIcon={getSportIcon(m.sport)}
                  date={m.date}
                  time={m.time}
                  groundName={m.groundName}
                  area={m.area}
                  slotsOpen={m.slotsOpen}
                  totalSlots={m.totalSlots}
                  skillLevel={m.skillLevel}
                  pricePerPlayer={m.feePerPlayer}
                  captainName={m.captainName}
                  isFeatured={index === 0 && m.slotsOpen <= 2}
                  onPress={() => handleMatchPress(m.id)}
                />
              ))
            )}
          </View>
          <View style={{ width: wide ? 310 : "100%", gap: 16 }}>
            <Text style={ui.heading}>Your next court</Text>
            <VenueBrowseCard />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Switch to Map View"
              onPress={() =>
                router.push({
                  pathname: "/(tabs)/venues",
                  params: {
                    view: "Map",
                    sport:
                      activeSport === "ALL" ? "All" : activeSport.toLowerCase(),
                  },
                })
              }
              style={ui.mapAction}
            >
              <Ionicons name="map-outline" size={18} color="#FF986B" />
              <Text style={ui.mapText}>Explore venues on the map</Text>
              <Ionicons name="arrow-forward" size={16} color="#FF986B" />
            </Pressable>
            <WeatherCompactBar weather={weather} loading={weatherLoading} />

          </View>
        </View>
      </ArtworkScrollView>
    </ThemedScreen>
  );
}
const ui = StyleSheet.create({
  page: { flex: 1, backgroundColor: "transparent" },
  topbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  location: { flexDirection: "row", alignItems: "center", gap: 6 },
  locationText: { color: "#FFF", fontSize: 12, fontWeight: "700" },
  actions: { flexDirection: "row", gap: 8 },
  round: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(20,21,24,.5)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  headingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  heading: {
    fontSize: 20,
    color: "#FFF",
    fontWeight: "800",
    letterSpacing: -0.4,
  },
  count: { color: "#FF986B", fontSize: 11 },
  filter: {
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,.2)",
    backgroundColor: "rgba(20,21,24,.35)",
  },
  selected: { backgroundColor: "#E85D26", borderColor: "#E85D26" },
  filterText: { color: "#E2E3E6", fontSize: 12, fontWeight: "700" },
  mapAction: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,.2)",
    backgroundColor: "rgba(20,21,24,.24)",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  mapText: { color: "#FFF", flex: 1, fontSize: 12, fontWeight: "600" },
  concierge: {
    padding: 18,
    borderRadius: 16,
    backgroundColor: "rgba(20,21,24,.24)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,.2)",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  conciergeTitle: { color: "#FFF", fontSize: 13, fontWeight: "700" },
  caption: { color: "#D4D7DC", fontSize: 12 },
});
