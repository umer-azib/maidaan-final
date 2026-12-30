import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "maidaan.areas.v1";

/** The areas chosen on Discover and Venues. Every area control uses this one list, and the phone remembers it. */
export const useAreaStore = create<{
  /** Ids of main areas and sub-areas. Empty means all of Lahore. */
  areas: string[];
  /** False until the remembered areas are read, so screens do not load everything first. */
  ready: boolean;
  setAreas(areas: string[]): void;
  hydrate(): Promise<void>;
}>((set, get) => ({
  areas: [],
  ready: false,
  setAreas(areas) {
    set({ areas, ready: true });
    void AsyncStorage.setItem(KEY, JSON.stringify(areas)).catch(() => {});
  },
  async hydrate() {
    let areas: string[] = [];
    try {
      const saved = JSON.parse((await AsyncStorage.getItem(KEY)) ?? "[]");
      if (Array.isArray(saved)) areas = saved.filter((id) => typeof id === "string");
    } catch {
      // Unreadable choice: start with all of Lahore.
    }
    // A choice made while this was loading wins.
    if (!get().ready) set({ areas, ready: true });
  },
}));
