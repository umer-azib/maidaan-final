import { useEffect, useState } from "react";
import { api } from "./api";
import { responseData } from "./venueService";
import type { MainArea } from "../utils/areas";
export interface ServiceCity {
  id: string;
  name: string;
  enabled: boolean;
  latitude: number;
  longitude: number;
  bounds: { south: number; north: number; west: number; east: number };
  areas: MainArea[];
}
let loaded: Promise<ServiceCity[]> | null = null;
export const locationService = {
  /** The list only changes with a new version of the app, so it is loaded once. */
  cities(): Promise<ServiceCity[]> {
    loaded ??= api
      .load<{ cities: ServiceCity[] }>("/api/locations", true)
      .then((response) => responseData(response).cities)
      .catch((error) => {
        loaded = null;
        throw error;
      });
    return loaded;
  },
};

export function useCities() {
  const [cities, setCities] = useState<ServiceCity[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    locationService
      .cities()
      .then((found) => {
        if (!active) return;
        setCities(found);
        setError(null);
      })
      .catch((e: Error) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [attempt]);
  return { cities, error, retry: () => setAttempt((n) => n + 1) };
}
