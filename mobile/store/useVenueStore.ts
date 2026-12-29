import { create } from 'zustand';

interface VenueStore {
  /** The venue a hub owner is working on. Null means their first venue. */
  selected: { userId: string; venueId: string } | null;
  select: (userId: string, venueId: string) => void;
}

export const useVenueStore = create<VenueStore>((set) => ({
  selected: null,
  select: (userId, venueId) => set({ selected: { userId, venueId } }),
}));
