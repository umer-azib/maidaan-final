import { Router } from 'express';
import { MatchController } from '../controllers/matchController.js';
import { JoinRequestController } from '../controllers/joinRequestController.js';
import { MatchLifecycleController } from '../controllers/matchLifecycleController.js';
import { authenticateSupabaseUser, authorizeRoles } from '../middleware/auth.js';

const router = Router();

// Create match fixture (only TEAM_CAPTAIN)
router.post('/', authenticateSupabaseUser, authorizeRoles('TEAM_CAPTAIN'), MatchController.createMatch);

// Discover match listings
router.get('/', authenticateSupabaseUser, MatchController.getMatches);

// The signed-in user's own matches, past and upcoming
router.get('/mine', authenticateSupabaseUser, MatchLifecycleController.myMatches);

// What the signed-in user can do with this match, and who is in it
router.get('/:id/state', authenticateSupabaseUser, MatchLifecycleController.matchState);
router.get('/:id/roster', authenticateSupabaseUser, MatchLifecycleController.roster);

// Leaving is for players; cancelling and completing are for the match captain
router.post('/:id/leave', authenticateSupabaseUser, authorizeRoles('PLAYER'), MatchLifecycleController.leaveMatch);
router.post('/:id/cancel', authenticateSupabaseUser, authorizeRoles('TEAM_CAPTAIN'), MatchLifecycleController.closeMatch('CANCEL'));
router.post('/:id/complete', authenticateSupabaseUser, authorizeRoles('TEAM_CAPTAIN'), MatchLifecycleController.closeMatch('COMPLETE'));

// Match details by id (404 if not found)
router.get('/:id', authenticateSupabaseUser, MatchController.getMatchById);

// Player requests to join a match slot (only PLAYER)
router.post('/:id/join', authenticateSupabaseUser, authorizeRoles('PLAYER'), JoinRequestController.createJoinRequest);

// Captain retrieves requests for their match (only TEAM_CAPTAIN)
router.get('/:id/requests', authenticateSupabaseUser, authorizeRoles('TEAM_CAPTAIN'), JoinRequestController.getMatchRequests);

export default router;
