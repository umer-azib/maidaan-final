import { api } from './api';
import { MatchSlotItem } from '../constants/matches';
import { Sport, SkillLevel } from '../types';

export interface CreateMatchPayload {
  teamId?: string;
  sport: Sport;
  title: string;
  format?: string;
  date: string;
  startTime: string;
  venueName: string;
  area: string;
  skillLevel: SkillLevel;
  totalCapacity: number;
  openSlots: number;
  contributionPerPlayer?: number | null;
  notes?: string | null;
  schematicMapPosition?: { x: number; y: number };
}

/** The server applies every filter. */
export interface MatchFilters {
  /** Words from the sport, title, team, captain, venue or area. */
  search?: string;
  sport?: Sport;
  /** Ids of main areas and sub-areas, any of them. */
  areas?: string[];
  skillLevel?: SkillLevel;
  /** YYYY-MM-DD, Pakistan time. */
  date?: string;
  /** The last day, when it covers more than one. */
  dateTo?: string;
  minOpenSlots?: number;
}

export interface BackendMatchRecord {
  id: string;
  captainId: string;
  captainName?: string;
  teamId?: string;
  teamName?: string;
  sport: Sport;
  title: string;
  format?: string;
  date: string;
  startTime: string;
  /** Set when the match is played in booked slots. */
  durationMinutes?: number | null;
  venueName: string;
  area: string;
  skillLevel: SkillLevel;
  totalCapacity: number;
  openSlots: number;
  contributionPerPlayer?: number | null;
  notes?: string | null;
  status: 'OPEN' | 'FULL' | 'UPCOMING' | 'CANCELLED' | 'COMPLETED';
  mapPosition?: { x: number; y: number };
  createdAt?: string;
  updatedAt?: string;
}

const SPORT_LABELS: Record<Sport, string> = {
  cricket: 'Cricket',
  badminton: 'Badminton',
  padel: 'Padel',
  football: 'Football',
};

export function toFrontendMatch(item: BackendMatchRecord): MatchSlotItem {
  const sportLabel = SPORT_LABELS[item.sport] || 'Sport';
  const feeLabel = item.contributionPerPlayer
    ? `Rs. ${item.contributionPerPlayer.toLocaleString()}`
    : 'Free';

  const skillFormatted =
    item.skillLevel.charAt(0).toUpperCase() + item.skillLevel.slice(1);

  return {
    id: item.id,
    title: item.title,
    sport: item.sport,
    sportLabel,
    format: item.format || `${sportLabel} Match`,
    date: item.date,
    time: item.startTime,
    startTime: item.startTime,
    durationMinutes: item.durationMinutes ?? undefined,
    groundName: item.venueName,
    area: item.area,
    slotsOpen: item.openSlots,
    totalSlots: item.totalCapacity,
    skillLevel: skillFormatted,
    feePerPlayer: feeLabel,
    captainName: item.captainName || 'Match Host',
    captainId: item.captainId,
    teamName: item.teamName,
    description:
      item.notes ||
      `${item.format || sportLabel} fixture organized by ${
        item.captainName || 'Team Captain'
      }. Contact host or request to join.`,
    status: item.status,
    isClosed:
      item.status === 'CANCELLED' ||
      item.status === 'COMPLETED' ||
      // Match times are Pakistan local time.
      Date.parse(`${item.date}T${item.startTime}+05:00`) <= Date.now(),
    coordinates:
      item.mapPosition &&
      typeof item.mapPosition.x === 'number' &&
      typeof item.mapPosition.y === 'number'
        ? item.mapPosition
        : { x: 50, y: 50 },
  };
}

export const matchService = {
  /**
   * GET /api/matches
   * Retrieve discoverable match listings from PostgreSQL.
   */
  async getMatches(filters?: MatchFilters): Promise<MatchSlotItem[]> {
    let endpoint = '/api/matches';
    const queryParams: string[] = [];

    if (filters?.sport) queryParams.push(`sport=${encodeURIComponent(filters.sport)}`);
    if (filters?.areas?.length) queryParams.push(`areas=${encodeURIComponent(filters.areas.join('|'))}`);
    if (filters?.skillLevel) queryParams.push(`skillLevel=${encodeURIComponent(filters.skillLevel)}`);

    if (filters?.search) queryParams.push(`q=${encodeURIComponent(filters.search)}`);
    if (filters?.date) queryParams.push(`date=${filters.date}`);
    if (filters?.dateTo) queryParams.push(`dateTo=${filters.dateTo}`);
    if (filters?.minOpenSlots) queryParams.push(`openSlots=${filters.minOpenSlots}`);

    if (queryParams.length > 0) {
      endpoint += `?${queryParams.join('&')}`;
    }

    // Discover shows its own loading state, so typing never covers the screen.
    const res = await api.load<{ matches: BackendMatchRecord[] }>(endpoint, true);

    if (res.error || !res.data) {
      throw new Error(res.error || 'Failed to retrieve match listings from server.');
    }

    if (Array.isArray(res.data.matches)) {
      return res.data.matches.map(toFrontendMatch);
    }

    return [];
  },

  /**
   * GET /api/matches/:id
   * Fetch single match details. Returns null if 404.
   */
  async getMatchById(id: string, quiet = false): Promise<MatchSlotItem | null> {
    const res = await api.load<BackendMatchRecord>(`/api/matches/${id}`, quiet);

    if (res.status === 404) {
      return null;
    }

    if (res.error || !res.data) {
      throw new Error(res.error || 'Failed to retrieve match fixture from server.');
    }

    return toFrontendMatch(res.data);
  },

  /**
   * GET /api/captain/matches
   * Fetch matches owned by authenticated team captain.
   */
  async getCaptainMatches(quiet = false): Promise<MatchSlotItem[]> {
    const res = await api.load<{ matches: BackendMatchRecord[] }>('/api/captain/matches', quiet);

    if (res.error || !res.data) {
      throw new Error(res.error || 'Failed to retrieve captain match listings from server.');
    }

    if (Array.isArray(res.data.matches)) {
      return res.data.matches.map(toFrontendMatch);
    }

    return [];
  },

  /**
   * POST /api/matches
   * Create and persist new match fixture on backend.
   */
  async createMatch(payload: CreateMatchPayload): Promise<MatchSlotItem> {
    const res = await api.post<BackendMatchRecord>('/api/matches', payload);

    if (!res.data || res.error) {
      throw new Error(res.error || 'Failed to create match fixture.');
    }

    return toFrontendMatch(res.data);
  },

  /**
   * PATCH /api/captain/matches/:id/recruitment
   * Safely update open slots and derived recruitment state.
   */
  async updateMatchRecruitment(matchId: string, openSlots: number): Promise<BackendMatchRecord> {
    const res = await api.patch<{ match: BackendMatchRecord; message: string }>(
      `/api/captain/matches/${matchId}/recruitment`,
      { openSlots }
    );

    if (!res.data || res.error) {
      throw new Error(res.error || 'Failed to update match recruitment.');
    }

    return res.data.match;
  },
};
