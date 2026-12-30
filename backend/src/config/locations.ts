import { lahoreAreas, type MainArea, type MapBox, type SubArea } from "./lahoreAreas.js";

// Launch coverage. Enable another city here when its venue coverage is ready.
export interface ServiceCity {
  id: string;
  name: string;
  enabled: boolean;
  latitude: number;
  longitude: number;
  bounds: { south: number; north: number; west: number; east: number };
  areas: MainArea[];
}
/** A main area, and its phase, block or sector when that is known. */
export interface Place {
  area: MainArea;
  subArea?: SubArea;
}
export const serviceCities: ServiceCity[] = [
  {
    id: "lahore",
    name: "Lahore",
    enabled: true,
    latitude: 31.5204,
    longitude: 74.3587,
    bounds: { south: 31.15, north: 31.75, west: 74.05, east: 74.65 },
    areas: lahoreAreas,
  },
];
export const normalizeLocation = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Finds a main area or a sub-area by id. */
export function findPlace(cityId: unknown, id: unknown): Place | undefined {
  if (!id) return undefined;
  for (const area of serviceCities.find((c) => c.enabled && c.id === cityId)?.areas ?? []) {
    if (area.id === id) return { area };
    const subArea = area.subAreas.find((sub) => sub.id === id);
    if (subArea) return { area, subArea };
  }
  return undefined;
}
/** The city, main area and sub-area. A sub-area id is also accepted as the area. */
export function serviceLocation(cityId: unknown, areaId?: unknown, subAreaId?: unknown) {
  const city = serviceCities.find((c) => c.enabled && c.id === cityId);
  const place = findPlace(cityId, areaId);
  const subArea = place?.subArea ?? place?.area.subAreas.find((sub) => sub.id === subAreaId);
  return { city, area: place?.area, subArea };
}
/** "DHA Phase 5", "Saddar, Cantt" or "Shadman". */
export function placeName({ area, subArea }: Partial<Place>): string {
  if (!subArea) return area?.name ?? "";
  return normalizeLocation(subArea.name).startsWith(normalizeLocation(area!.name)) ? subArea.name : `${subArea.name}, ${area!.name}`;
}
/** True when a saved place is in one of the chosen areas. A main area includes all of its sub-areas. */
export const inChosenAreas = (place: { areaId?: string | null; subAreaId?: string | null }, chosen: string[]) =>
  !chosen.length || chosen.some((id) => id === place.areaId || id === place.subAreaId);
export const isInBox = ([south, west, north, east]: MapBox, latitude: number, longitude: number) =>
  latitude >= south && latitude <= north && longitude >= west && longitude <= east;

const NUMERALS: Record<string, string> = { i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7", viii: "8", ix: "9", x: "10", xi: "11", xii: "12", xiii: "13" };
/** Whole words between spaces, with "III" read as "3". */
const words = (text: string) => ` ${normalizeLocation(text).split(" ").map((word) => NUMERALS[word] ?? word).join(" ")} `;

/** True when a venue is in the place someone asked for, by its saved area or its written address. */
export function isInPlace(venue: { city_id?: string | null; area_id?: string | null; sub_area_id?: string | null; location: string }, place: string) {
  const wanted = words(place).replace(/ (lahore|pakistan)(?= )/g, "");
  const { city, area, subArea } = serviceLocation(venue.city_id || "lahore", venue.area_id, venue.sub_area_id);
  if (!wanted.trim()) return Boolean(city);
  const asked = areaForAddress("lahore", place);
  if (asked && area === asked.area && (!asked.subArea || asked.subArea === subArea)) return true;
  return [venue.location, ...[area, subArea].flatMap((item) => (item ? [item.name, ...item.aliases] : []))].some((text) => words(text).includes(wanted));
}

/**
 * Finds a known area named in an address, preferring the most specific name.
 * This is a text suggestion, not a boundary check. A block such as "Ravi Block" only counts with its main area.
 */
export function areaForAddress(cityId: unknown, address: string): Place | undefined {
  const text = words(address);
  const mentions = (item: SubArea) =>
    [item.name, ...item.aliases].map(words).filter((name) => text.includes(name)).sort((a, b) => b.length - a.length)[0]?.length ?? 0;
  const city = serviceCities.find((c) => c.enabled && c.id === cityId);
  const found = (city?.areas ?? []).flatMap((area) => {
    const main = mentions(area);
    return [
      { place: { area } as Place, length: main },
      ...area.subAreas.map((subArea) => ({ place: { area, subArea }, length: /Block$/.test(subArea.name) && !main ? 0 : mentions(subArea) && mentions(subArea) + main })),
    ];
  });
  return found.filter((item) => item.length).sort((a, b) => b.length - a.length)[0]?.place;
}
/** The saved ids for an area written as text. */
export function placeIds(text: string): { areaId: string | null; subAreaId: string | null } {
  const place = areaForAddress("lahore", text);
  return { areaId: place?.area.id ?? null, subAreaId: place?.subArea?.id ?? null };
}
