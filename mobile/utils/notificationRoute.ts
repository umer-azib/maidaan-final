import type { InAppNotification } from '../services/notificationService';

type Target = Pick<InAppNotification, 'type' | 'matchId' | 'roomId' | 'bookingId' | 'venueId' | 'supportQueryId'>;

/** The screen a notification opens. The list, the banner and browser alerts all use this. */
export function notificationRoute({ type, matchId, roomId, bookingId, venueId, supportQueryId }: Target): string {
  switch (type) {
    case 'CHAT_MESSAGE':
      return roomId ? `/chat/${roomId}` : '/chat';
    case 'JOIN_REQUEST_RECEIVED':
    case 'MATCH_INVITE_JOINED':
    case 'MATCH_INVITE_DECLINED':
    case 'MATCH_INVITE_EXPIRED':
      return matchId ? `/captain/join-requests?matchId=${matchId}` : '/captain/dashboard';
    case 'JOIN_REQUEST_ACCEPTED':
      return matchId ? `/match/confirmed?matchId=${matchId}` : '/discover';
    case 'JOIN_REQUEST_REJECTED':
      return matchId ? `/match/request-sent?matchId=${matchId}` : '/discover';
    case 'BOOKING_CREATED':
    case 'BOOKING_CONFIRMED':
    case 'BOOKING_CANCELLED':
      return bookingId ? `/bookings/${bookingId}` : '/bookings';
    case 'VENUE_APPROVED':
    case 'VENUE_REJECTED':
    case 'VENUE_CHANGES_NEEDED':
      return venueId ? `/hub/verification?venueId=${venueId}` : '/hub/verification';
    case 'CAPTAIN_ACCESS':
      return '/captain/dashboard';
    case 'SUPPORT_QUERY':
      return supportQueryId ? `/support/${supportQueryId}` : '/admin/support';
    case 'SUPPORT_REPLY':
      return supportQueryId ? `/support/${supportQueryId}` : '/support?tab=mine';
    default:
      return matchId ? `/match/${matchId}` : '/notifications';
  }
}

/** Numbers above 99 are shown as "99+", so a badge never grows too wide. */
export const badgeLabel = (count: number): string | undefined =>
  count > 99 ? '99+' : count > 0 ? String(count) : undefined;
