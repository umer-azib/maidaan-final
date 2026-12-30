import { Sport, SkillLevel, Role, JoinRequestStatus } from '../models/supabaseRepo.js';
import { SourceMetadata } from '../rag/types.js';

export type AgentIntent =
  | 'MATCHMAKING'
  | 'COACHING'
  | 'WEATHER'
  | 'GENERAL'
  | 'HUB_DISCOVERY'
  | 'CAPTAIN'
  | 'MY_BOOKINGS'
  | 'MY_MATCHES'
  | 'SLOT_SEARCH'
  | 'PRIVATE'
  | 'ADMIN';

export interface AgentClassificationResult {
  intent: AgentIntent;
  sport?: Sport;
  area?: string;
  skillLevel?: SkillLevel;
  confidence?: number;
  reasoning?: string;
}

export interface AgentChatRequest {
  message: string;
}

// ---------------------------------------------------------------------------
// Strictly Typed Tool Result Structures (Zero `any`)
// ---------------------------------------------------------------------------

export interface MatchSummary {
  id: string;
  title: string;
  sport: Sport;
  date: string;
  startTime: string;
  venueName: string;
  area: string;
  skillLevel: SkillLevel;
  totalCapacity: number;
  openSlots: number;
  contributionPerPlayer?: number | null;
}

export interface MatchSearchResult {
  tool: 'searchMatchesTool';
  totalFound: number;
  matches: MatchSummary[];
  criteria: {
    sport?: Sport;
    area?: string;
    skillLevel?: SkillLevel;
  };
}

export interface WeatherResult {
  tool: 'getWeatherForecastTool';
  location: string;
  temperatureC: number;
  condition: string;
  rainProbability: number;
  windSpeedKmh: number;
  recommendation: 'OUTDOOR_SUITABLE' | 'CAUTION' | 'INDOOR_PREFERRED';
  reason: string;
  timestamp: string;
  isFallback: boolean;
  error?: string;
}

export interface HubSummary {
  id: string;
  name: string;
  location: string;
  sports: Sport[];
  courtCount: number;
  isVerified: boolean;
  demoListing?: boolean;
  contactNumber?: string | null;
}

export interface HubSearchResult {
  tool: 'searchHubsTool';
  hubs: HubSummary[];
  totalFound: number;
  criteria: {
    sport?: Sport;
    area?: string;
    verifiedOnly?: boolean;
  };
}

export interface CaptainMatchSummary {
  id: string;
  title: string;
  sport: Sport;
  date: string;
  startTime: string;
  venueName: string;
  area: string;
  skillLevel: SkillLevel;
  totalCapacity: number;
  openSlots: number;
  status: string;
  contributionPerPlayer?: number | null;
}

export interface CaptainMatchesResult {
  tool: 'getCaptainMatchesTool';
  matches: CaptainMatchSummary[];
  total: number;
  openSlotsCount: number;
}

export interface CaptainJoinRequestSummary {
  id: string;
  matchId: string;
  matchTitle: string;
  sport: Sport;
  playerId: string;
  playerName: string;
  skillLevel: string;
  status: JoinRequestStatus;
  message?: string | null;
  createdAt: string;
}

export interface CaptainJoinRequestsResult {
  tool: 'getCaptainJoinRequestsTool';
  requests: CaptainJoinRequestSummary[];
  pendingCount: number;
  total: number;
}

export interface CoachingResult {
  tool: 'coachingProvider';
  sport: Sport;
  provider?: string;
  requestId?: string;
  isFallback?: boolean;
  usedBackup?: boolean;
}

export interface BookingSummary {
  id: string;
  venueName: string;
  courtName: string;
  sport: Sport;
  startsAt: string;
  endsAt: string;
  /** Rupees. */
  total: number;
  stage: 'UPCOMING' | 'CURRENT' | 'PAST';
  status: 'CONFIRMED' | 'PAYMENT_PENDING' | 'CANCELLED' | 'EXPIRED';
  /** True for a booking at one of the person's own venues. */
  atMyVenue: boolean;
}
export interface MyBookingsResult {
  tool: 'myBookingsTool';
  bookings: BookingSummary[];
  total: number;
}

export interface MyPlaySummary {
  matchId: string;
  title: string;
  sport: Sport;
  date: string;
  startTime: string;
  venueName: string;
  kind: 'MATCH' | 'REQUEST' | 'INVITE';
  /** "Captain", "Playing", "Waiting for an answer" and so on. */
  status: string;
}
export interface MyMatchesResult {
  tool: 'myMatchesTool';
  items: MyPlaySummary[];
  total: number;
}

export interface SlotOption {
  venueId: string;
  venueName: string;
  location: string;
  demoListing: boolean;
  courtId: string;
  courtName: string;
  date: string;
  hours: number;
  startsAt: string;
  endsAt: string;
  /** Rupees for all the hours. */
  total: number;
  /** Set when nothing fitted: which wish this option comes closest to meeting. */
  nearest?: 'TIME' | 'AREA' | 'PRICE' | 'DAY';
}
export interface SlotSearchResult {
  tool: 'findSlotsTool';
  criteria: SlotRequest;
  options: SlotOption[];
  /** Courts that fit every wish. */
  totalFound: number;
  question?: 'SPORT' | 'DAY' | 'SPORT_AND_DAY';
  problem?: 'OUTSIDE_LAHORE' | 'DATE_PASSED' | 'DATE_TOO_FAR';
}

import type { SlotRequest } from './understand/slotRequest.js';
import { CaptainActionSummary } from './actions/types.js';
export * from './actions/types.js';

export type AgentToolName =
  | 'searchMatchesTool'
  | 'getWeatherForecastTool'
  | 'searchHubsTool'
  | 'getCaptainMatchesTool'
  | 'getCaptainJoinRequestsTool'
  | 'prepareCreateMatchAction'
  | 'prepareAcceptJoinRequestAction'
  | 'prepareRejectJoinRequestAction'
  | 'executeCaptainAction'
  | 'myBookingsTool'
  | 'myMatchesTool'
  | 'findSlotsTool'
  | 'coachingProvider'
  | 'none';

export type AgentToolResult =
  | MatchSearchResult
  | WeatherResult
  | HubSearchResult
  | CaptainMatchesResult
  | CaptainJoinRequestsResult
  | CoachingResult
  | MyBookingsResult
  | MyMatchesResult
  | SlotSearchResult
  | null;

// ---------------------------------------------------------------------------
// HTTP Response Contract
// ---------------------------------------------------------------------------

export interface AgentChatResponse {
  synthesis?: {provider: string; usedBackup: boolean};
  intent: AgentIntent;
  message: string;
  toolUsed?: AgentToolName;
  toolResult?: AgentToolResult;
  data?: AgentToolResult; // Backward-compatible alias
  action?: CaptainActionSummary | null;
  sources?: SourceMetadata[] | null;
  requestId: string;
  durationMs: number;
}
