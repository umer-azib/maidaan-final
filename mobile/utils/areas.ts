/** [south, west, north, east] */
export type MapBox = [number, number, number, number];
export interface SubArea {
  id: string;
  name: string;
  aliases: string[];
  box: MapBox | null;
}
export interface MainArea extends SubArea {
  subAreas: SubArea[];
}
export interface AreaMatch {
  area: MainArea;
  subAreas: SubArea[];
}

const words = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const fits = (item: SubArea, query: string): boolean => [item.name, ...item.aliases].some((name) => words(name).includes(query));

/** Main areas that fit the search. When only some sub-areas fit, just those are listed. */
export function searchAreas(areas: MainArea[], search: string): AreaMatch[] {
  const query = words(search);
  return areas.flatMap((area) => {
    if (!query || fits(area, query)) return [{ area, subAreas: area.subAreas }];
    const subAreas = area.subAreas.filter((sub) => fits(sub, query) || words(`${area.name} ${sub.name}`).includes(query));
    return subAreas.length ? [{ area, subAreas }] : [];
  });
}

/** The id of a main area stands for all of it, so it is never kept together with one of its sub-areas. */
export function toggleArea(chosen: string[], main: MainArea, id: string): string[] {
  if (chosen.includes(id)) return chosen.filter((item) => item !== id);
  const inside = new Set(main.subAreas.map((sub) => sub.id));
  return [...chosen.filter((item) => (id === main.id ? !inside.has(item) : item !== main.id)), id];
}

/** "All of DHA", "DHA Phase 5", "Saddar, Cantt" or "Wapda Town". */
export function areaTitle(areas: MainArea[], id: string): string {
  for (const area of areas) {
    if (area.id === id) return area.subAreas.length ? `All of ${area.name}` : area.name;
    const sub = area.subAreas.find((item) => item.id === id);
    if (sub) return placeTitle(area, sub);
  }
  return id;
}
export const placeTitle = (area: SubArea, sub?: SubArea): string =>
  !sub ? area.name : words(sub.name).includes(words(area.name)) ? sub.name : `${sub.name}, ${area.name}`;

/** The map area that shows every chosen area. Null when one of them has no known outline. */
export function areasBox(areas: MainArea[], chosen: string[]): MapBox | null {
  // Some sub-areas have no outline, so their main area is shown instead.
  const boxes = chosen.map((id) => {
    const main = areas.find((area) => area.id === id || area.subAreas.some((sub) => sub.id === id));
    return main?.subAreas.find((sub) => sub.id === id)?.box ?? main?.box;
  });
  if (!boxes.length || boxes.some((box) => !box)) return null;
  const known = boxes as MapBox[];
  return [
    Math.min(...known.map((box) => box[0])), Math.min(...known.map((box) => box[1])),
    Math.max(...known.map((box) => box[2])), Math.max(...known.map((box) => box[3])),
  ];
}

/** True when a pin is clearly not in the area the venue is listed under. */
export function pinIsOutside(areas: MainArea[], id: string, latitude: number | null, longitude: number | null): boolean {
  const box = areasBox(areas, id ? [id] : []);
  if (!box || latitude == null || longitude == null) return false;
  // The outlines are rough, so a pin within about 500 metres is fine.
  const near = 0.005;
  return latitude < box[0] - near || latitude > box[2] + near || longitude < box[1] - near || longitude > box[3] + near;
}
