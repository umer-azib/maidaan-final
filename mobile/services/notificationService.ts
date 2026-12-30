import { api } from './api';

export type NotificationType =
  | 'JOIN_REQUEST_RECEIVED'
  | 'JOIN_REQUEST_ACCEPTED'
  | 'JOIN_REQUEST_REJECTED'
  | 'MATCH_INVITE'
  | 'MATCH_INVITE_JOINED'
  | 'MATCH_INVITE_DECLINED'
  | 'MATCH_INVITE_EXPIRED'
  | 'MATCH_PLAYER_LEFT'
  | 'MATCH_CANCELLED'
  | 'MATCH_COMPLETED'
  | 'CHAT_MESSAGE'
  | 'BOOKING_CREATED'
  | 'BOOKING_CONFIRMED'
  | 'BOOKING_CANCELLED'
  | 'VENUE_APPROVED'
  | 'VENUE_REJECTED'
  | 'VENUE_CHANGES_NEEDED'
  | 'CAPTAIN_ACCESS'
  | 'SUPPORT_QUERY'
  | 'SUPPORT_REPLY';

export interface InAppNotification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  matchId?: string | null;
  joinRequestId?: string | null;
  inviteId?: string | null;
  roomId?: string | null;
  bookingId?: string | null;
  venueId?: string | null;
  supportQueryId?: string | null;
  /** How many chat messages this one notification stands for. */
  messageCount?: number;
  isRead: boolean;
  createdAt: string;
}

export interface Inbox {
  unreadNotifications: number;
  unreadMessages: number;
  /** Unread messages for each chat that has any. */
  rooms: Record<string, number>;
  /** The newest unread notifications. */
  recent: InAppNotification[];
}

export const notificationService = {
  /** Every unread number, in one background request. */
  async getInbox(): Promise<Inbox> {
    const res = await api.load<Inbox>('/api/notifications/inbox', true);
    if (res.error || !res.data) throw new Error(res.error || 'Failed to load unread counts.');
    return res.data;
  },

  /**
   * GET /api/notifications
   * Fetch all notifications for current authenticated user.
   */
  async getNotifications(quiet = false): Promise<InAppNotification[]> {
    const res = await api.load<{ notifications: InAppNotification[] }>('/api/notifications', quiet);

    if (res.error || !res.data) {
      throw new Error(res.error || 'Failed to fetch notifications.');
    }

    if (Array.isArray(res.data.notifications)) {
      return res.data.notifications;
    }

    return [];
  },

  /**
   * PATCH /api/notifications/:id/read
   * Mark a specific notification as read.
   */
  async markAsRead(id: string): Promise<InAppNotification> {
    const res = await api.request<{ success: boolean; notification: InAppNotification }>(
      `/api/notifications/${id}/read`,
      { method: 'PATCH', _loadingRoute: 'background' }
    );

    if (res.error || !res.data || !res.data.notification) {
      throw new Error(res.error || 'Failed to mark notification as read.');
    }

    return res.data.notification;
  },

  /**
   * PATCH /api/notifications/read-all
   * Mark all unread notifications as read.
   */
  async markAllAsRead(): Promise<number> {
    const res = await api.request<{ success: boolean; updatedCount: number }>(
      '/api/notifications/read-all',
      { method: 'PATCH', _loadingRoute: 'background' }
    );

    if (res.error || !res.data) {
      throw new Error(res.error || 'Failed to mark all notifications as read.');
    }

    return res.data.updatedCount;
  },
};
