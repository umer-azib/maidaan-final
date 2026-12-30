import { runRpc, usesSqlRules } from '../models/matchLifecycleRepo.js';
import { SupabaseRepo, type ChatMessageOutput, type NotificationOutput } from '../models/supabaseRepo.js';
import { emitRoomMessage, emitToUsers } from '../socket/socketServer.js';

export interface Inbox {
  unreadNotifications: number;
  unreadMessages: number;
  /** Unread messages for each chat that has any. */
  rooms: Record<string, number>;
  /** The newest unread notifications, for the in-app banner. */
  recent: NotificationOutput[];
}

/** All unread numbers live in the database, so every device shows the same ones. */
export async function getInbox(userId: string): Promise<Inbox> {
  if (usesSqlRules()) return runRpc('get_inbox', { p_user_id: userId });
  const recent = (await SupabaseRepo.getUserNotifications(userId)).filter((item) => !item.isRead);
  return { unreadNotifications: recent.length, unreadMessages: 0, rooms: {}, recent: recent.slice(0, 10) };
}

/** False when the user is not in this chat. */
export async function markChatRead(roomId: string, userId: string): Promise<boolean> {
  if (!usesSqlRules()) return SupabaseRepo.isChatRoomMember(roomId, userId);
  return runRpc('mark_chat_read', { p_room_id: roomId, p_user_id: userId });
}

/** Asks these people's screens to reload their numbers. It carries no private data. */
export function refreshInbox(userIds: string[]): void {
  emitToUsers(userIds.filter(Boolean), 'inbox:changed', {});
}

/** Shows a saved message to everyone with the chat open, and updates the numbers for everyone in it. */
export function announceMessage(message: ChatMessageOutput, memberIds: string[]): void {
  emitRoomMessage(message.roomId, message);
  refreshInbox(memberIds);
}
