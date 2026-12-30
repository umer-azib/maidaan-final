import { ThemedScreen } from "../../components/ui/ThemedScreen";
import { ArtworkHero, ArtworkScrollView } from "../../components/ui/Artwork";
import React, { useState } from "react";
import {
  View,
  Text,
  KeyboardAvoidingView,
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
import { SearchBar } from "../../components/ui/SearchBar";
import { DatePopup } from "../../components/ui/DatePopup";
import { AreaPicker } from "../../components/locations/AreaPicker";
import { FormModal } from "../../components/ui/FormModal";
import { useAreaStore } from "../../store/useAreaStore";
import { useAuthStore } from "../../store/useAuthStore";
import { useDrawerStore } from "../../store/useDrawerStore";
import { Card, styles as venueStyles } from "../../components/venues/VenueUI";
import { DemoNote } from "../../components/venues/DemoNote";
import { useCities } from "../../services/locationService";
import { areaTitle } from "../../utils/areas";
import { venueService } from "../../services/venueService";
import type { Venue } from "../../types/venue";
import { addDays, dayLabel, dayRange, pakistanToday, type DayChoice } from "../../utils/venueCalendar";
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
  day: DayChoice;
  skill: string;
  spots: string;
}
const ANY = "Any";
const DAYS: { id: DayChoice; title: string }[] = [
  { id: "ANY", title: "Any day" },
  { id: "TODAY", title: "Today" },
  { id: "TOMORROW", title: "Tomorrow" },
  { id: "WEEKEND", title: "This weekend" },
];
const NO_FILTERS: ExtraFilters = { day: "ANY", skill: ANY, spots: ANY };

export default function DiscoverScreen() {
  const insets = useSafeAreaInsets();
  const wide = useWindowDimensions().width >= 960;
  const [activeSport, setActiveSport] = useState<SportFilter>("ALL");
  const [search, setSearch] = useState("");
  const [extra, setExtra] = useState<ExtraFilters>(NO_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [pickingDay, setPickingDay] = useState(false);
  const [pickingArea, setPickingArea] = useState(false);
  const { areas, setAreas, ready: areasReady } = useAreaStore();
  const canLoad = useAuthStore((state) => state.isAuthenticated) && areasReady;
  const { cities } = useCities();
  const location = !areas.length
    ? `All ${cities[0]?.name ?? "Lahore"}`
    : areas.length === 1 && cities[0] ? areaTitle(cities[0].areas, areas[0]) : `${areas.length} ${areas.length === 1 ? "area" : "areas"}`;
  const today = pakistanToday();
  const dayTitle = DAYS.find((day) => day.id === extra.day)?.title ?? dayLabel(extra.day);
  // Every active filter, with the change that removes it.
  const active: { label: string; remove: () => void }[] = [
    ...(activeSport === "ALL" ? [] : [{ label: SPORT_FILTERS.find((s) => s.key === activeSport)!.label, remove: () => setActiveSport("ALL") }]),
    ...areas.map((id) => ({ label: areaTitle(cities[0]?.areas ?? [], id), remove: () => setAreas(areas.filter((area) => area !== id)) })),
    ...(extra.day === "ANY" ? [] : [{ label: dayTitle, remove: () => setExtra((e) => ({ ...e, day: "ANY" })) }]),
    ...(extra.skill === ANY ? [] : [{ label: extra.skill, remove: () => setExtra((e) => ({ ...e, skill: ANY })) }]),
    ...(extra.spots === ANY ? [] : [{ label: `${extra.spots} spots`, remove: () => setExtra((e) => ({ ...e, spots: ANY })) }]),
  ];
  const extraCount = active.length - (activeSport === "ALL" ? 0 : 1);
  const isFiltered = Boolean(search.trim()) || active.length > 0;
  const clearAll = () => {
    setSearch("");
    setExtra(NO_FILTERS);
    setAreas([]);
    setActiveSport("ALL");
  };
  // Typing waits a moment before it asks the server.
  const [typed, setTyped] = useState("");
  React.useEffect(() => {
    const timer = setTimeout(() => setTyped(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const filters = React.useMemo<MatchFilters>(
    () => ({
      search: typed || undefined,
      areas,
      sport: activeSport === "ALL" ? undefined : (activeSport.toLowerCase() as Sport),
      ...dayRange(extra.day, today),
      skillLevel: extra.skill === ANY ? undefined : (extra.skill.toLowerCase() as SkillLevel),
      minOpenSlots: extra.spots === ANY ? undefined : parseInt(extra.spots, 10),
    }),
    [typed, activeSport, extra.day, today, extra.skill, extra.spots, areas],
  );
  const [matches, setMatches] = useState<MatchSlotItem[]>([]);
  const [venues, setVenues] = useState<Venue[]>([]);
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
      const [data, nearby] = await Promise.all([
        matchService.getMatches(filters),
        filters.areas?.length ? venueService.inAreas(filters.sport, filters.areas) : [],
      ]);
      // A slower answer for an earlier search must not replace this one.
      if (isMountedRef.current && order === latestLoad.current) {
        setMatches(data || []);
        setVenues(nearby);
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
      if (canLoad) loadMatches();
      return () => {
        isMountedRef.current = false;
      };
    }, [loadMatches, canLoad]),
  );
  useFocusEffect(
    React.useCallback(() => {
      loadWeather();
    }, [loadWeather]),
  );

  const closeAreaPicker = React.useCallback(() => setPickingArea(false), []);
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
      <KeyboardAvoidingView style={{ flex: 1 }}>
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
          <Pressable
            onPress={() => {
              // The menu takes the focus, so nothing behind it may keep it.
              if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) document.activeElement.blur();
              useDrawerStore.getState().open();
            }}
            accessibilityRole="button"
            accessibilityLabel="Open menu"
            style={[ui.round, { width: 44, height: 44, borderRadius: 22 }]}
          >
            <Ionicons name="menu" size={22} color="#E85D26" />
          </Pressable>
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
              <View style={ui.headingActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Location: ${location}`}
                  onPress={() => setPickingArea(true)}
                  style={[ui.filter, ui.headingButton, { flexShrink: 1 }]}
                >
                  <Ionicons name="location-outline" size={16} color="#E85D26" />
                  <Text numberOfLines={1} style={[ui.filterText, { flexShrink: 1 }]}>{location}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Create a match"
                  onPress={() => router.push("/captain/create-match")}
                  style={[ui.filter, ui.headingButton]}
                >
                  <Ionicons name="add" size={16} color="#E85D26" />
                  <Text numberOfLines={1} style={ui.filterText}>Create match</Text>
                </Pressable>
              </View>
            </View>
            <Text style={ui.count}>{isLoading ? 'Loading…' : `${matches.length} ${matches.length === 1 ? 'match' : 'matches'}`}</Text>
            <SearchBar
              value={search}
              onChange={setSearch}
              label="Search matches"
              placeholder="Sport, match, team, captain, venue or area"
            />
            <View style={ui.chips}>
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
            {active.length ? (
              <View style={ui.chips}>
                {active.map((filter) => (
                  <Pressable
                    key={filter.label}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove filter: ${filter.label}`}
                    onPress={filter.remove}
                    style={ui.activeFilter}
                  >
                    <Text style={[ui.filterText, { flexShrink: 1 }]}>{filter.label}</Text>
                    <Ionicons name="close" size={14} color="#E85D26" />
                  </Pressable>
                ))}
              </View>
            ) : null}
            {showFilters ? (
              <Card>
                <Text style={venueStyles.label}>Day</Text>
                <View style={ui.chips}>
                  {DAYS.map(({ id, title }) => (
                    <Chip key={id} title={title} chosen={extra.day === id} onPress={() => setExtra((e) => ({ ...e, day: id }))} />
                  ))}
                  <Chip
                    title={DAYS.some((day) => day.id === extra.day) ? "Pick a date" : dayTitle}
                    chosen={!DAYS.some((day) => day.id === extra.day)}
                    onPress={() => setPickingDay(true)}
                  />
                </View>
                <AreaPicker value={areas} onChange={setAreas} />
                <View style={{ flexDirection: wide ? "row" : "column", gap: 16 }}>
                  <View style={wide ? { flex: 1 } : undefined}>
                    <Text style={[venueStyles.label, { marginBottom: 8 }]}>Skill level</Text>
                    <View style={ui.chips}>
                      {[ANY, "Beginner", "Intermediate", "Advanced"].map((skill) => (
                        <Chip key={skill} title={skill} label={`Skill level: ${skill}`} chosen={extra.skill === skill} onPress={() => setExtra((e) => ({ ...e, skill }))} />
                      ))}
                    </View>
                  </View>
                  <View style={wide ? { flex: 1 } : undefined}>
                    <Text style={[venueStyles.label, { marginBottom: 8 }]}>Open spots</Text>
                    <View style={ui.chips}>
                      {[ANY, "1 or more", "2 or more", "4 or more"].map((spots) => (
                        <Chip key={spots} title={spots.replace(" or more", "+")} label={`Open spots: ${spots}`} chosen={extra.spots === spots} onPress={() => setExtra((e) => ({ ...e, spots }))} />
                      ))}
                    </View>
                  </View>
                </View>
                {pickingDay ? (
                  <DatePopup
                    value={DAYS.some((day) => day.id === extra.day) ? null : extra.day}
                    today={today}
                    lastDate={addDays(today, 365)}
                    onClose={() => setPickingDay(false)}
                    onChoose={(day) => setExtra((e) => ({ ...e, day }))}
                  />
                ) : null}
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
                  venues.length
                    ? "No upcoming match fits these filters. Pick a venue below to book a slot or start your own match there."
                    : isFiltered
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
            {venues.length && !error ? (
              <>
                <Text style={ui.heading}>{areas.length > 1 ? "Venues in these areas" : "Venues in this area"}</Text>
                {venues.map((venue) => (
                  <Pressable
                    key={venue.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Open venue ${venue.name}`}
                    onPress={() => router.push(`/hubs/${venue.id}`)}
                  >
                    <Card>
                      <Text style={venueStyles.heading}>{venue.name}</Text>
                      <Text style={venueStyles.text}>{venue.areaLabel || venue.location}</Text>
                      <Text style={venueStyles.text}>
                        {venue.sports.join(" · ")} · {venue.spaces.length} {venue.spaces.length === 1 ? "court" : "courts"}
                      </Text>
                      <DemoNote show={venue.demoListing} />
                    </Card>
                  </Pressable>
                ))}
              </>
            ) : null}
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
      </KeyboardAvoidingView>
      <FormModal visible={pickingArea} onClose={closeAreaPicker}>
        <AreaPicker label="Location" value={areas} onChange={setAreas} onDone={closeAreaPicker} />
      </FormModal>
    </ThemedScreen>
  );
}
function Chip({ title, label = title, chosen, onPress }: { title: string; label?: string; chosen: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: chosen }} onPress={onPress} style={[ui.chip, chosen && ui.selected]}>
      <Text style={[ui.filterText, chosen && { color: "#0C0D0E" }]}>{title}</Text>
    </Pressable>
  );
}
const ui = StyleSheet.create({
  chip: { minHeight: 40, justifyContent: "center", paddingHorizontal: 13, borderRadius: 20, borderWidth: 1, borderColor: "rgba(255,255,255,.2)", backgroundColor: "rgba(20,21,24,.35)" },
  page: { flex: 1, backgroundColor: "transparent" },
  topbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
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
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  headingActions: { flexDirection: "row", alignItems: "center", gap: 8, maxWidth: "100%" },
  headingButton: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 13 },
  heading: {
    flexShrink: 1,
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
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  activeFilter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    maxWidth: "100%",
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#E85D26",
    backgroundColor: "rgba(232,93,38,.12)",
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
