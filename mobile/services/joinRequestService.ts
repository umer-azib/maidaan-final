import { api } from './api';
import { RuleError, type MatchInvite, type MatchStatus } from './matchLifecycleService';
import { matchService } from './matchService';
import { requestFilter } from '../utils/requestFilters';
import { Sport, SkillLevel } from '../types';

export type JoinRequestStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'INVITED'
  | 'DECLINED'
  | 'EXPIRED'
  | 'LEFT';

export interface JoinRequest {
  id: string;
  matchId: string;
  playerId: string;
  status: JoinRequestStatus;
  message?: string | null;
  createdAt: string;
  updatedAt: string;
  matchTitle?: string;
  sport?: Sport;
  venueName?: string;
  date?: string;
  startTime?: string;
}

export interface CaptainJoinRequest {
  id: string;
  matchId: string;
  playerId: string;
  playerName: string;
  preferredSports: Sport[];
  /** Level for this match's sport. Null when the player has not added that sport. */
  skillLevel: SkillLevel | null;
  primaryLocation: string;
  status: JoinRequestStatus;
  message?: string | null;
  createdAt: string;
  avatarUrl?: string | null;
  attempt: number;
  isSpam: boolean;
  previouslyRejected: boolean;
  isParticipant: boolean;
  invitesBlocked: boolean;
  activeInvite: MatchInvite | null;
}

export interface AcceptJoinRequestResponse {
  request: JoinRequest;
  openSlots?: number;
  matchStatus?: MatchStatus;
  outcome?: 'JOINED' | 'INVITED' | 'REJECTED';
  message?: string;
}

export const joinRequestService = {
  /**
   * POST /api/matches/:id/join
   * Player submits a join request for a specific match fixture.
   */
  async createJoinRequest(matchId: string, message?: string): Promise<JoinRequest> {
    const res = await api.post<JoinRequest>(`/api/matches/${matchId}/join`, {
      message: message ? message.trim() : undefined,
    });

    if (res.error || !res.data) {
      throw new RuleError(res.error || 'Failed to submit join request.', res.code);
    }

    return res.data;
  },

  /**
   * GET /api/join-requests/me
   * Retrieve current player's join requests with fixture summary.
   */
  async getMyJoinRequests(): Promise<JoinRequest[]> {
    const res = await api.get<{ requests: JoinRequest[] }>('/api/join-requests/me');

    if (res.error || !res.data) {
      throw new Error(res.error || 'Failed to load your join requests.');
    }

    if (Array.isArray(res.data.requests)) {
      return res.data.requests;
    }

    return [];
  },

  /** The player takes back a request the captain has not answered. */
  async cancelJoinRequest(requestId: string): Promise<void> {
    const res = await api.delete(`/api/join-requests/${requestId}`);
    if (res.error) throw new RuleError(res.error, res.code);
  },

  /** How many requests wait for this captain: the "Pending" number on the Join Requests page. */
  async countPending(): Promise<number> {
    const matches = (await matchService.getCaptainMatches(true)).filter(({ status }) => status !== 'CANCELLED' && status !== 'COMPLETED');
    const lists = await Promise.all(matches.map(({ id }) => joinRequestService.getMatchJoinRequests(id, true)));
    return lists.flat().filter((request) => requestFilter(request) === 'pending').length;
  },

  /**
   * GET /api/matches/:id/requests
   * Captain retrieves all join requests for an owned match fixture.
   */
  async getMatchJoinRequests(matchId: string, quiet = false): Promise<CaptainJoinRequest[]> {
    const res = await api.load<{ requests: CaptainJoinRequest[] }>(`/api/matches/${matchId}/requests`, quiet);

    if (res.error || !res.data) {
      throw new Error(res.error || 'Failed to load join requests for this fixture.');
    }

    if (Array.isArray(res.data.requests)) {
      return res.data.requests;
    }

    return [];
  },

  /**
   * PATCH /api/join-requests/:id
   * Captain accepts or rejects a join request.
   */
  async updateJoinRequest(
    requestId: string,
    action: 'ACCEPT' | 'REJECT'
  ): Promise<AcceptJoinRequestResponse> {
    const res = await api.patch<AcceptJoinRequestResponse>(`/api/join-requests/${requestId}`, {
      action,
    });

    if (res.error || !res.data) {
      throw new RuleError(res.error || `Failed to ${action.toLowerCase()} request.`, res.code);
    }

    return res.data;
  },
};
