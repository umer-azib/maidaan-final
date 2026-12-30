import { create } from 'zustand';
import { chatService } from '../services/chatService';
import { notificationService, type InAppNotification, type Inbox } from '../services/notificationService';

const EMPTY = { unreadNotifications: 0, unreadMessages: 0, rooms: {} as Record<string, number> };

interface InboxStore {
  unreadNotifications: number;
  unreadMessages: number;
  /** Unread messages for each chat that has any. */
  rooms: Record<string, number>;
  /** The chat on screen. Its messages count as read at once and never show a banner. */
  openRoomId: string | null;
  banner: InAppNotification | null;
  /** Newest notification already shown or already there at start. Null until the first load. */
  seenUntil: string | null;
  load: (isVisible?: boolean) => Promise<InAppNotification[]>;
  openRoom: (roomId: string) => void;
  closeRoom: (roomId: string) => void;
  hideBanner: () => void;
  clear: () => void;
}

/** Takes one chat out of the numbers. */
function withoutRoom(inbox: Inbox, roomId: string): Inbox {
  const { [roomId]: read = 0, ...rooms } = inbox.rooms;
  const recent = inbox.recent.filter((item) => item.roomId !== roomId);
  return {
    rooms,
    recent,
    unreadMessages: inbox.unreadMessages - read,
    unreadNotifications: inbox.unreadNotifications - (inbox.recent.length - recent.length),
  };
}

let session = 0;
let latestLoad = 0;

export const useInboxStore = create<InboxStore>((set, get) => ({
  ...EMPTY,
  openRoomId: null,
  banner: null,
  seenUntil: null,

  /** Reads every number from the server. Returns what is new since the last load. */
  load: async (isVisible = true) => {
    const startedIn = session;
    const order = ++latestLoad;
    let inbox = await notificationService.getInbox();
    const openRoomId = isVisible ? get().openRoomId : null;
    if (openRoomId && (inbox.rooms[openRoomId] || inbox.recent.some((item) => item.roomId === openRoomId))) {
      await chatService.markRead(openRoomId);
      inbox = withoutRoom(inbox, openRoomId);
    }
    // Ignore an answer for a signed-out account, or one that a newer answer has replaced.
    if (startedIn !== session || order !== latestLoad) return [];
    const { seenUntil } = get();
    const fresh = seenUntil === null ? [] : inbox.recent.filter((item) => item.createdAt > seenUntil);
    // An invite has its own pop-up, so it needs no banner.
    const banner = fresh.find((item) => item.type !== 'MATCH_INVITE');
    set((state) => ({
      unreadNotifications: inbox.unreadNotifications,
      unreadMessages: inbox.unreadMessages,
      rooms: inbox.rooms,
      seenUntil: [seenUntil ?? '', ...inbox.recent.map((item) => item.createdAt)].sort().at(-1)!,
      banner: banner ?? state.banner,
    }));
    return fresh;
  },
  openRoom: (roomId) => {
    set((state) => ({ openRoomId: roomId, banner: state.banner?.roomId === roomId ? null : state.banner }));
    void get().load().catch(() => {});
  },
  closeRoom: (roomId) => set((state) => (state.openRoomId === roomId ? { openRoomId: null } : {})),
  hideBanner: () => set({ banner: null }),
  clear: () => {
    session++;
    // The open chat stays: its screen says when it closes, even after a page refresh.
    set({ ...EMPTY, banner: null, seenUntil: null });
  },
}));
