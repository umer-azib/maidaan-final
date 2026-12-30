import { isTest } from '../config/runtime.js';
import { supabaseAdmin } from '../lib/supabase.js';

/**
 * Requests, invites, leaving and closing matches. The rules live in PostgreSQL
 * functions (migration 20261230000002) so they are atomic and use server time.
 */
type RpcRunner = (name: string, args: Record<string, unknown>) => Promise<any>;
let testRunner: RpcRunner | null = null;

/** Lets tests run the real SQL on an isolated in-process database. */
export function setRpcRunnerForTests(runner: RpcRunner | null): void {
  if (!isTest()) throw new Error('The SQL runner can only be replaced in tests.');
  testRunner = runner;
}

/** False only in older unit tests, which use the in-memory store instead. */
export const usesSqlRules = (): boolean => !isTest() || testRunner !== null;

export async function runRpc(name: string, args: Record<string, unknown> = {}): Promise<any> {
  if (testRunner) return testRunner(name, args);
  const { data, error } = await supabaseAdmin.rpc(name, args);
  if (error) throw new Error(error.message || `Database operation ${name} failed.`);
  return data;
}

export type InviteStatus = 'SENT' | 'OPENED' | 'JOINED' | 'DECLINED' | 'EXPIRED' | 'CANCELLED';

export interface MatchInvite {
  id: string;
  matchId: string;
  playerId: string;
  captainId: string;
  requestId: string;
  status: InviteStatus;
  sentAt: string;
  /** An unopened invite lapses at this time. */
  openBy: string;
  openedAt: string | null;
  /** The answer deadline, set when the invite is first opened. */
  expiresAt: string | null;
  matchTitle: string;
  sport: string;
  venueName: string;
  area: string;
  date: string;
  startTime: string;
  captainName: string;
  playerName: string;
}

export interface RuleResult {
  success: boolean;
  code?: string;
  error?: string;
  [key: string]: any;
}

export const MatchLifecycleRepo = {
  openInvite: (inviteId: string, playerId: string): Promise<RuleResult> =>
    runRpc('open_match_invite', { p_invite_id: inviteId, p_player_id: playerId }),
  joinInvite: (inviteId: string, playerId: string): Promise<RuleResult> =>
    runRpc('join_match_invite', { p_invite_id: inviteId, p_player_id: playerId }),
  declineInvite: (inviteId: string, playerId: string, block: boolean): Promise<RuleResult> =>
    runRpc('decline_match_invite', { p_invite_id: inviteId, p_player_id: playerId, p_block: block }),
  expireInvites: (): Promise<MatchInvite[]> => runRpc('expire_match_invites'),
  activeInvites: (playerId: string): Promise<{ serverNow: string; invites: MatchInvite[] }> =>
    runRpc('list_active_invites', { p_player_id: playerId }),
  leaveMatch: (matchId: string, playerId: string): Promise<RuleResult> =>
    runRpc('leave_match', { p_match_id: matchId, p_player_id: playerId }),
  /** releaseSlot also cancels the captain's booking of the court. */
  closeMatch: (matchId: string, captainId: string, action: 'CANCEL' | 'COMPLETE', releaseSlot = false): Promise<RuleResult> =>
    runRpc('close_match', { p_match_id: matchId, p_captain_id: captainId, p_action: action, p_release_slot: releaseSlot }),
  matchState: (matchId: string, userId: string): Promise<any | null> =>
    runRpc('get_match_state', { p_match_id: matchId, p_user_id: userId }),
  roster: (matchId: string): Promise<any[]> => runRpc('get_match_roster', { p_match_id: matchId }),
  myMatches: (userId: string): Promise<any[]> => runRpc('list_my_matches', { p_user_id: userId }),
};
