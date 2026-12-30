import { announceSlots, emitToUsers } from '../socket/socketServer.js';
import { SupabaseRepo } from '../models/supabaseRepo.js';
import { MatchInvite, MatchLifecycleRepo } from '../models/matchLifecycleRepo.js';

export type MatchEventType =
  | 'REQUEST_SENT' | 'REQUEST_CANCELLED' | 'REQUEST_ACCEPTED' | 'REQUEST_REJECTED'
  | 'INVITE_SENT' | 'INVITE_OPENED' | 'INVITE_JOINED' | 'INVITE_DECLINED' | 'INVITE_EXPIRED'
  | 'PLAYER_LEFT' | 'MATCH_CANCELLED' | 'MATCH_COMPLETED';

/** Tells both people's screens to reload. The payload carries ids only; data comes from the API. */
export function emitMatchEvent(
  type: MatchEventType,
  matchId: string,
  userIds: string[],
  extra: { inviteId?: string; playerId?: string } = {},
): void {
  if (type === 'REQUEST_ACCEPTED' || type === 'INVITE_JOINED') {
    // Everyone who joins sees the squad chat at once; opening the match chat repairs it if this fails.
    SupabaseRepo.findOrCreateGroupRoom(matchId).catch((error) =>
      console.error('[matchEvents] Squad chat was not prepared:', (error as Error).message));
  }
  emitToUsers(userIds, 'match:event', { type, matchId, ...extra });
  // The match may be played in a venue slot that shows its open spots.
  announceSlots({ matchId });
}

export function emitInviteEvent(type: MatchEventType, invite: MatchInvite): void {
  emitMatchEvent(type, invite.matchId, [invite.playerId, invite.captainId], {
    inviteId: invite.id,
    playerId: invite.playerId,
  });
}

/** Marks lapsed invites in the database and announces each one once. */
export async function sweepExpiredInvites(): Promise<void> {
  try {
    for (const invite of await MatchLifecycleRepo.expireInvites()) emitInviteEvent('INVITE_EXPIRED', invite);
  } catch (error) {
    console.error('[matchEvents] Expiry check failed:', (error as Error).message);
  }
}

/** The database decides expiry; this timer only makes the live update arrive on time. */
export function scheduleExpiryCheck(invite: MatchInvite): void {
  const deadline = invite.status === 'OPENED' ? invite.expiresAt : invite.openBy;
  if (!deadline) return;
  setTimeout(sweepExpiredInvites, Math.max(0, Date.parse(deadline) - Date.now()) + 250).unref();
}

/** Backstop for timers lost in a restart. */
export function startExpirySweeper(): void {
  void sweepExpiredInvites();
  setInterval(sweepExpiredInvites, 60_000).unref();
}
