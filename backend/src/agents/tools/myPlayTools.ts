import { MatchLifecycleRepo, runRpc } from '../../models/matchLifecycleRepo.js';
import { SupabaseRepo } from '../../models/supabaseRepo.js';
import type { BookingSummary, MyBookingsResult, MyMatchesResult, MyPlaySummary } from '../types.js';

export type BookingStage = 'ACTIVE' | 'UPCOMING' | 'CURRENT' | 'PAST' | 'ALL';

/** The signed-in person's bookings and, for an owner, those at their own venues. `userId` always comes from the login. */
export async function myBookingsTool(
  userId: string,
  { scopes, stage, dateFrom, dateTo }: { scopes: ('CUSTOMER' | 'OWNER')[]; stage: BookingStage; dateFrom?: string; dateTo?: string },
): Promise<MyBookingsResult> {
  const lists = await Promise.all(scopes.map(async (scope) => {
    const found = await runRpc('assistant_bookings', { p_user: userId, p_scope: scope, p_when: stage, p_from: dateFrom ?? null, p_to: dateTo ?? null });
    return { total: found.total as number, bookings: (found.bookings as Omit<BookingSummary, 'atMyVenue'>[]).map((booking) => ({ ...booking, atMyVenue: scope === 'OWNER' })) };
  }));
  return { tool: 'myBookingsTool', bookings: lists.flatMap((list) => list.bookings), total: lists.reduce((sum, list) => sum + list.total, 0) };
}

export type PlayPart = 'UPCOMING' | 'PAST' | 'REQUESTS' | 'INVITES';

/** The signed-in person's matches, unanswered requests and invites. `userId` always comes from the login. */
export async function myMatchesTool(userId: string, parts: PlayPart[]): Promise<MyMatchesResult> {
  const wants = (part: PlayPart) => parts.includes(part);
  const [matches, requests, active] = await Promise.all([
    wants('UPCOMING') || wants('PAST') ? MatchLifecycleRepo.myMatches(userId) : [],
    wants('REQUESTS') ? SupabaseRepo.getPlayerJoinRequests(userId) : [],
    wants('INVITES') ? MatchLifecycleRepo.activeInvites(userId) : null,
  ]);
  const isOver = (match: any) => match.started || ['CANCELLED', 'COMPLETED'].includes(match.status);
  const ofMatch = (match: any): MyPlaySummary => ({
    matchId: match.id, title: match.title, sport: match.sport, date: match.date, startTime: match.startTime, venueName: match.venueName, kind: 'MATCH',
    status: match.status === 'CANCELLED' ? 'Cancelled' : match.status === 'COMPLETED' ? 'Completed' : match.isCaptain ? 'You are the captain' : match.started ? 'Played' : 'You are playing',
  });
  const items: MyPlaySummary[] = [
    ...(active?.invites ?? []).map((invite): MyPlaySummary => ({
      matchId: invite.matchId, title: invite.matchTitle, sport: invite.sport as MyPlaySummary['sport'], date: invite.date, startTime: invite.startTime,
      venueName: invite.venueName, kind: 'INVITE', status: 'Waiting for your answer',
    })),
    ...requests.filter((request) => request.status === 'PENDING').map((request): MyPlaySummary => ({
      matchId: request.matchId, title: request.matchTitle ?? 'Match', sport: request.sport!, date: request.date ?? '', startTime: request.startTime ?? '',
      venueName: request.venueName ?? '', kind: 'REQUEST', status: 'Waiting for the captain',
    })),
    // The list arrives newest first, so the next match to play is at its end.
    ...(wants('UPCOMING') ? matches.filter((match: any) => !isOver(match)).map(ofMatch).reverse() : []),
    ...(wants('PAST') ? matches.filter(isOver).map(ofMatch) : []),
  ];
  return { tool: 'myMatchesTool', items: items.slice(0, 10), total: items.length };
}
