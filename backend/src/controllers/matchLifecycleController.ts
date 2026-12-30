import type { Request, Response } from 'express';
import { MatchLifecycleRepo, RuleResult } from '../models/matchLifecycleRepo.js';
import { SlotRepo } from '../models/slotRepo.js';
import { refreshInbox } from '../services/inbox.js';
import { emitInviteEvent, emitMatchEvent, scheduleExpiryCheck } from '../services/matchEvents.js';
import { removeUserFromRoom } from '../socket/socketServer.js';
import { sendRuleFailure } from '../utils/ruleFailure.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Shared auth, id and error handling, so each action below is only its own rule. */
function action(run: (req: Request, res: Response, userId: string, id: string) => Promise<void>) {
  return async (req: Request, res: Response): Promise<void> => {
    const userId = req.auth?.userId;
    if (!userId) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.params.id !== undefined && !UUID.test(req.params.id)) {
      res.status(404).json({ error: 'Not found.', code: 'NOT_FOUND' });
      return;
    }
    try {
      await run(req, res, userId, req.params.id);
    } catch (error) {
      console.error('[MatchLifecycleController]', (error as Error).message);
      res.status(500).json({ error: 'Something went wrong. Please try again.' });
    }
  };
}

const succeeded = (res: Response, result: RuleResult): boolean => {
  if (!result.success) sendRuleFailure(res, result);
  return result.success;
};

export const MatchLifecycleController = {
  activeInvites: action(async (_req, res, userId) => {
    res.json(await MatchLifecycleRepo.activeInvites(userId));
  }),

  openInvite: action(async (_req, res, userId, id) => {
    const result = await MatchLifecycleRepo.openInvite(id, userId);
    if (!succeeded(res, result)) return;
    if (result.firstOpen) {
      emitInviteEvent('INVITE_OPENED', result.invite);
      scheduleExpiryCheck(result.invite);
    }
    res.json({ invite: result.invite, serverNow: result.serverNow });
  }),

  joinInvite: action(async (_req, res, userId, id) => {
    const result = await MatchLifecycleRepo.joinInvite(id, userId);
    if (!succeeded(res, result)) return;
    if (!result.repeated) emitInviteEvent('INVITE_JOINED', result.invite);
    res.json({ invite: result.invite, openSlots: result.openSlots, matchStatus: result.matchStatus });
  }),

  declineInvite: action(async (req, res, userId, id) => {
    const result = await MatchLifecycleRepo.declineInvite(id, userId, req.body?.dontInviteAgain === true);
    if (!succeeded(res, result)) return;
    emitInviteEvent('INVITE_DECLINED', result.invite);
    res.json({ invite: result.invite });
  }),

  leaveMatch: action(async (_req, res, userId, id) => {
    const result = await MatchLifecycleRepo.leaveMatch(id, userId);
    if (!succeeded(res, result)) return;
    if (result.chatRoomId) removeUserFromRoom(userId, result.chatRoomId);
    emitMatchEvent('PLAYER_LEFT', id, [userId, result.captainId], { playerId: userId });
    res.json({ openSlots: result.openSlots, matchStatus: result.matchStatus });
  }),

  closeMatch: (kind: 'CANCEL' | 'COMPLETE') =>
    action(async (req, res, userId, id) => {
      const result = await MatchLifecycleRepo.closeMatch(id, userId, kind, req.body?.releaseSlot === true);
      if (!succeeded(res, result)) return;
      emitMatchEvent(kind === 'CANCEL' ? 'MATCH_CANCELLED' : 'MATCH_COMPLETED', id, [userId, ...result.affected]);
      if (result.slotReleased) refreshInbox([userId, result.venueOwnerId]);
      res.json({ matchStatus: result.matchStatus, slotReleased: result.slotReleased });
    }),

  matchState: action(async (_req, res, userId, id) => {
    const state = await MatchLifecycleRepo.matchState(id, userId);
    if (!state) res.status(404).json({ error: 'Match fixture not found.', code: 'NOT_FOUND' });
    else res.json({ ...state, bookingId: state.isCaptain ? await SlotRepo.bookingOfMatch(id, userId) : null });
  }),

  roster: action(async (_req, res, _userId, id) => {
    res.json({ players: await MatchLifecycleRepo.roster(id) });
  }),

  myMatches: action(async (_req, res, userId) => {
    res.json({ matches: await MatchLifecycleRepo.myMatches(userId) });
  }),
};
