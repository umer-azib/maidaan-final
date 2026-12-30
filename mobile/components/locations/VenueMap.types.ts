import type { MapBox } from "../../utils/areas";
export interface MapPoint {
  id: string;
  title: string;
  /** Shown under the title when the pin is tapped. */
  area?: string;
  sports?: string;
  latitude: number;
  longitude: number;
}
export interface VenueMapProps {
  points: MapPoint[];
  /** The chosen areas, as [south, west, north, east]. The map zooms to them. */
  box?: MapBox | null;
  center?: { latitude: number; longitude: number };
  onSelect?: (id: string) => void;
  onPick?: (latitude: number, longitude: number) => void;
  onUnavailable?: () => void;
}
