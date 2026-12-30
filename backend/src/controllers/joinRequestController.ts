import { decideJoinRequest } from '../services/joinDecisionService.js';
import { emitMatchEvent } from '../services/matchEvents.js';
import { sendRuleFailure } from '../utils/ruleFailure.js';
import { Request, Response } from 'express';
import { JoinRequestError, SupabaseRepo } from '../models/supabaseRepo.js';

export const JoinRequestController = {
  /**
   * POST /api/matches/:id/join
   * Player requests to join a match slot.
   * Only PLAYER role allowed.
   */
  async createJoinRequest(req: Request, res: Response): Promise<void> {
    try {
      if (!req.auth || !req.auth.userId) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }

      const matchId = req.params.id;
      const playerId = req.auth.userId;

      if (!matchId || typeof matchId !== 'string') {
        res.status(400).json({ error: 'Valid match ID is required in URL parameter.' });
        return;
      }

      // Validate message length if provided (max 300 chars)
      const rawMessage = req.body?.message;
      if (rawMessage && (typeof rawMessage !== 'string' || rawMessage.length > 300)) {
        res.status(400).json({ error: 'Message cannot exceed 300 characters.' });
        return;
      }

      const newRequest = await SupabaseRepo.createJoinRequest({
        matchId,
        playerId,
        message: rawMessage || null,
      });

      if (newRequest.captainId) {
        emitMatchEvent('REQUEST_SENT', matchId, [newRequest.captainId, playerId], { playerId });
      }

      res.status(201).json({
        id: newRequest.id,
        matchId: newRequest.matchId,
        playerId: newRequest.playerId,
        status: newRequest.status,
        attempt: newRequest.attempt ?? 1,
        isSpam: newRequest.isSpam ?? false,
        message: newRequest.message,
        createdAt: newRequest.createdAt,
        updatedAt: newRequest.updatedAt,
      });
    } catch (err: any) {
      if (err instanceof JoinRequestError) {
        sendRuleFailure(res, { code: err.code, error: err.message });
        return;
      }
      console.error('[JoinRequestController.createJoinRequest] Internal error:', err);
      res.status(500).json({ error: 'Internal server error while creating join request.' });
    }
  },

  /**
   * GET /api/join-requests/me
   * Retrieve current player's join requests with fixture summary.
   */
  async getMyRequests(req: Request, res: Response): Promise<void> {
    try {
      if (!req.auth || !req.auth.userId) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }

      const playerId = req.auth.userId;
      const requests = await SupabaseRepo.getPlayerJoinRequests(playerId);

      res.json({ requests });
    } catch (err: any) {
      console.error('[JoinRequestController.getMyRequests] Internal error:', err);
      res.status(500).json({ error: 'Internal server error while fetching your requests.' });
    }
  },

  /**
   * DELETE /api/join-requests/:id
   * The player takes back their own request while it has no answer.
   */
  async cancelRequest(req: Request, res: Response): Promise<void> {
    try {
      const playerId = req.auth!.userId;
      const { matchId, captainId } = await SupabaseRepo.cancelJoinRequest(req.params.id, playerId);
      emitMatchEvent('REQUEST_CANCELLED', matchId, [captainId, playerId], { playerId });
      res.json({ success: true });
    } catch (err: any) {
      if (err instanceof JoinRequestError) {
        sendRuleFailure(res, { code: err.code, error: err.message });
        return;
      }
      console.error('[JoinRequestController.cancelRequest] Internal error:', err?.message);
      res.status(500).json({ error: 'Internal server error while cancelling your request.' });
    }
  },

  /**
   * GET /api/matches/:id/requests
   * Retrieve join requests for a specific match.
   * Only the owning TEAM_CAPTAIN can access.
   */
  async getMatchRequests(req: Request, res: Response): Promise<void> {
    try {
      if (!req.auth || !req.auth.userId) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }

      const matchId = req.params.id;
      const captainId = req.auth.userId;

      const viewer = await SupabaseRepo.getMatchViewer(matchId, captainId);
      if (!viewer) {
        res.status(404).json({ error: 'Match fixture not found.' });
        return;
      }

      // Verify captain ownership
      if (!viewer.isCaptain) {
        res.status(403).json({ error: 'Access forbidden: You do not own this match fixture.' });
        return;
      }

      const requests = await SupabaseRepo.getMatchJoinRequests(matchId, captainId);
      res.json({ requests });
    } catch (err: any) {
      console.error('[JoinRequestController.getMatchRequests] Internal error:', err);
      res.status(500).json({ error: 'Internal server error while fetching match requests.' });
    }
  },

  /**
   * PATCH /api/join-requests/:id
   * Captain accepts or rejects a join request.
   * Body: { action: "ACCEPT" | "REJECT" }
   */
  async updateRequestStatus(req: Request, res: Response): Promise<void> {
    try {
      if (!req.auth || !req.auth.userId) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }

      const requestId = req.params.id;
      const captainId = req.auth.userId;
      const { action } = req.body;

      if (!action || (action !== 'ACCEPT' && action !== 'REJECT')) {
        res.status(400).json({ error: 'Invalid action. Allowed values are "ACCEPT" or "REJECT".' });
        return;
      }

      // Ownership, status, space and timing are all checked in one database transaction.
      const result = await decideJoinRequest(requestId, captainId, action);
      if (!result.success) {
        sendRuleFailure(res, result);
        return;
      }

      const invited = result.outcome === 'INVITED';
      res.json({
        request: result.request,
        openSlots: result.openSlots,
        matchStatus: result.matchStatus,
        outcome: action === 'REJECT' ? 'REJECTED' : invited ? 'INVITED' : 'JOINED',
        invite: result.invite,
        message:
          action === 'REJECT'
            ? 'Join request rejected.'
            : invited
              ? 'Invite sent. The player joins only after they accept.'
              : 'Join request accepted and player confirmed.',
      });
    } catch (err: any) {
      console.error('[JoinRequestController.updateRequestStatus] Internal error:', err);
      res.status(500).json({ error: 'Internal server error while processing request action.' });
    }
  },
};
