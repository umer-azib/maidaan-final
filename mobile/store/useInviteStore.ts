import { create } from 'zustand';
import { matchLifecycleService, type MatchInvite } from '../services/matchLifecycleService';

interface InviteStore {
  invites: MatchInvite[];
  /** Server time minus this device's time, so countdowns ignore a wrong phone clock. */
  clockOffset: number;
  /** Invites the player closed without answering. They stay available on the match page. */
  hidden: string[];
  load: () => Promise<void>;
  sync: (invite: MatchInvite, serverNow: string) => void;
  hide: (id: string) => void;
  show: (id: string) => void;
  clear: () => void;
}

const offsetFrom = (serverNow: string) => Date.parse(serverNow) - Date.now();

export const useInviteStore = create<InviteStore>((set) => ({
  invites: [],
  clockOffset: 0,
  hidden: [],
  load: async () => {
    const { invites, serverNow } = await matchLifecycleService.activeInvites();
    set({ invites, clockOffset: offsetFrom(serverNow) });
  },
  sync: (invite, serverNow) =>
    set((state) => ({
      clockOffset: offsetFrom(serverNow),
      invites: state.invites.map((item) => (item.id === invite.id ? invite : item)),
    })),
  hide: (id) => set((state) => ({ hidden: [...state.hidden, id] })),
  show: (id) => set((state) => ({ hidden: state.hidden.filter((item) => item !== id) })),
  clear: () => set({ invites: [], hidden: [] }),
}));
