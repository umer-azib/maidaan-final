import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Text } from "../theme/Primitives";
import { router, useFocusEffect } from "expo-router";
import { SearchBar } from "../ui/SearchBar";
import {
  Page,
  Card,
  Action,
  Choices,
  Notice,
  Busy,
  Gallery,
  styles,
} from "../../components/venues/VenueUI";
import { Venue, SPORTS } from "../../types/venue";
import { venueService } from "../../services/venueService";
import { AreaPicker } from "../../components/locations/AreaPicker";
import { DemoNote } from "./DemoNote";
import VenueMap from "../../components/locations/VenueMap";
import { useCities } from "../../services/locationService";
import { areasBox } from "../../utils/areas";
import { useAreaStore } from "../../store/useAreaStore";
import { ArtworkHero, ArtworkScrollView } from "../ui/Artwork";
export default function VenueDirectory({
  embedded = false,
  initialView = "List",
  sportFilter,
  initialSport,
  tabbed = false,
  initialSearch = '',
}: {
  embedded?: boolean;
  initialView?: string;
  sportFilter?: string;
  initialSport?: string;
  tabbed?: boolean;
  initialSearch?: string;
}) {
  const { cities } = useCities();
  // The area chosen on Discover also applies here. A search opened by a link starts without it.
  const shared = useAreaStore();
  const [ownAreas, setOwnAreas] = useState<string[]>([]);
  const { areas, setAreas } = initialSearch ? { areas: ownAreas, setAreas: setOwnAreas } : shared;
  const [view, setView] = useState(initialView);
  const [hubs, setHubs] = useState<Venue[]>([]),
    [search, setSearch] = useState(initialSearch),
    [term, setTerm] = useState(initialSearch.trim()),
    [sport, setSport] = useState(
      initialSport && SPORTS.includes(initialSport as any)
        ? initialSport
        : "All",
    ),
    [loading, setLoading] = useState(true),
    [error, setError] = useState<string | null>(null),
    [reload, setReload] = useState(0);
  const selectedSport = sportFilter ?? sport;
  const isFiltered = Boolean(search.trim() || areas.length || (!sportFilter && sport !== "All"));
  function clearAll() {
    setSearch("");
    setTerm("");
    setAreas([]);
    setSport("All");
  }
  useEffect(() => {setSearch(initialSearch);setTerm(initialSearch.trim());}, [initialSearch]);
  useEffect(() => {
    setView(initialView);
  }, [initialView]);
  useEffect(() => {
    if (initialSport)
      setSport(SPORTS.includes(initialSport as any) ? initialSport : "All");
  }, [initialSport]);
  useEffect(() => {
    const timer = setTimeout(() => setTerm(search.trim()), 350);
    return () => clearTimeout(timer);
  }, [search]);
  const points = useMemo(
    () =>
      hubs
        .filter((h) => h.latitude != null && h.longitude != null)
        .map((h) => ({
          id: h.id,
          title: h.name,
          area: h.areaLabel,
          sports: h.sports.map((s) => s[0].toUpperCase() + s.slice(1)).join(", "),
          latitude: h.latitude!,
          longitude: h.longitude!,
        })),
    [hubs],
  );
  const city = cities[0];
  const box = useMemo(() => areasBox(city?.areas ?? [], areas), [city, areas]);
  useFocusEffect(
    useCallback(() => {
      if (!shared.ready) return;
      let active = true;
      setLoading(true);
      setError(null);
      venueService
        .browse(
          selectedSport === "All" ? "" : selectedSport,
          term,
          areas,
        )
        .then((v) => {
          if (active) setHubs(v);
        })
        .catch((e) => {
          if (active) setError(e.message);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }, [selectedSport, term, reload, areas, shared.ready]),
  );
  const content = (
    <>
      <ArtworkHero
        kind="venues"
        eyebrow="Your game starts here"
        title="Find your court."
        subtitle="Explore venues, photos, facilities and available slots with prices."
      />
      <Card heading="Find a venue">
        <SearchBar value={search} onChange={setSearch} label="Search venues" placeholder="Venue name, area or sport" />
        <AreaPicker value={areas} onChange={setAreas} />
        <Choices
          label="View"
          options={["List", "Map"]}
          value={view}
          onChange={setView}
        />
        {!sportFilter ? (
          <Choices
            label="Sport"
            options={["All", ...SPORTS]}
            value={sport}
            onChange={setSport}
          />
        ) : null}
        {isFiltered ? <Action title="Clear search" secondary onPress={clearAll} /> : null}
      </Card>
      <Notice error={error} />
      {!error && view === "Map" ? (
        <>
          <VenueMap
            points={points}
            box={box}
            center={
              city
                ? { latitude: city.latitude, longitude: city.longitude }
                : undefined
            }
            onSelect={(id) => router.push(`/hubs/${id}` as any)}
          />
          <Text style={styles.text}>
            {points.length} {points.length === 1 ? "venue" : "venues"} on the map. Tap a numbered pin to see the venues inside it.
          </Text>
        </>
      ) : null}
      {error ? (
        <Action
          title="Retry loading hubs"
          secondary
          onPress={() => setReload((n) => n + 1)}
        />
      ) : null}
      {loading ? (
        <Busy />
      ) : !error && !hubs.length ? (
        <Card>
          <Text style={styles.heading}>No venues found</Text>
          <Text style={styles.text}>
            {isFiltered
              ? "No venue fits this search. Check the spelling, or try another area or sport."
              : "No venues are listed here yet."}
          </Text>
          {isFiltered ? <Action title="Show all venues" onPress={clearAll} /> : null}
        </Card>
      ) : !error ? (
        hubs.map((hub) => (
          <Card key={hub.id}>
            <Gallery urls={[...hub.photoUrls, ...hub.spaces.flatMap((space) => space.photoUrls)].slice(0, 1)} />
            <Text style={styles.heading}>{hub.name}</Text>
            <Text style={styles.text}>
              {[hub.areaLabel, hub.cityName].filter(Boolean).join(", ")}
            </Text>
            <Text style={styles.text}>{hub.location}</Text>
            <Text style={styles.text}>
              {hub.sports.join(" · ")} ·{" "}
              {hub.spaces.length} {hub.spaces.length === 1 ? "court" : "courts"}
            </Text>
            <DemoNote show={hub.demoListing} />
            <Action
              title={`View ${hub.name}`}
              onPress={() => router.push(`/hubs/${hub.id}` as any)}
            />
          </Card>
        ))
      ) : null}
    </>
  );
  return embedded ? (
    <ArtworkScrollView
      kind="venues"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.content}
    >
      {content}
    </ArtworkScrollView>
  ) : (
    <Page
      title="Sports hubs"
      artwork="venues"
      tabbed={tabbed}
      showBack={!tabbed}
    >
      {content}
    </Page>
  );
}
