import { api } from './api';
import type { JoinRequestStatus } from './joinRequestService';
import type { SkillLevel, Sport } from '../types';

export type MatchStatus = 'OPEN' | 'FULL' | 'UPCOMING' | 'CANCELLED' | 'COMPLETED';
export type InviteStatus = 'SENT' | 'OPENED' | 'JOINED' | 'DECLINED' | 'EXPIRED' | 'CANCELLED';

export interface MatchInvite {
  id: string;
  matchId: string;
  playerId: string;
  captainId: string;
  status: InviteStatus;
  openBy: string;
  expiresAt: string | null;
  matchTitle: string;
  sport: Sport;
  venueName: string;
  area: string;
  date: string;
  startTime: string;
  captainName: string;
}

/** What the signed-in user can do with a match. Always comes from the server. */
export interface MatchState {
  matchId: string;
  matchStatus: MatchStatus;
  openSlots: number;
  started: boolean;
  isCaptain: boolean;
  isParticipant: boolean;
  request: { id: string; status: JoinRequestStatus; attempt: number; isSpam: boolean } | null;
  nextRequestIsSpam: boolean;
  invitesBlocked: boolean;
  invite: MatchInvite | null;
  /** The captain's own booking for this match, while its slot can still be released. */
  bookingId: string | null;
  serverNow: string;
}

export interface RosterPlayer {
  name: string;
  isCaptain: boolean;
  skillLevel: SkillLevel | null;
  avatarUrl: string | null;
}

export interface MyMatch {
  id: string;
  title: string;
  sport: Sport;
  venueName: string;
  area: string;
  date: string;
  startTime: string;
  status: MatchStatus;
  isCaptain: boolean;
  started: boolean;
}

/** An error whose code says which rule refused the action. */
export class RuleError extends Error {
  constructor(message: string, public readonly code?: string) {
    super(message);
  }
}

// Live refreshes run in the background, so they must not cover the screen with a loader.
async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown, quiet = true): Promise<T> {
  const res = await api.request<T>(path, { method, body, ...(quiet ? { _loadingRoute: 'background' } : {}) });
  if (res.error || !res.data) throw new RuleError(res.error || 'Something went wrong. Please try again.', res.code);
  return res.data;
}

export const matchLifecycleService = {
  activeInvites: () => call<{ serverNow: string; invites: MatchInvite[] }>('GET', '/api/invites/active'),
  openInvite: (id: string) => call<{ invite: MatchInvite; serverNow: string }>('POST', `/api/invites/${id}/open`, {}),
  joinInvite: (id: string) => call<{ invite: MatchInvite }>('POST', `/api/invites/${id}/join`, {}),
  declineInvite: (id: string, dontInviteAgain: boolean) =>
    call<{ invite: MatchInvite }>('POST', `/api/invites/${id}/decline`, { dontInviteAgain }),
  state: (matchId: string) => call<MatchState>('GET', `/api/matches/${matchId}/state`),
  roster: async (matchId: string) => (await call<{ players: RosterPlayer[] }>('GET', `/api/matches/${matchId}/roster`)).players,
  myMatches: async () => (await call<{ matches: MyMatch[] }>('GET', '/api/matches/mine')).matches,
  leave: (matchId: string) => call('POST', `/api/matches/${matchId}/leave`, {}, false),
  cancel: (matchId: string, releaseSlot = false) => call('POST', `/api/matches/${matchId}/cancel`, { releaseSlot }, false),
  complete: (matchId: string) => call('POST', `/api/matches/${matchId}/complete`, {}, false),
};
