import { Router } from 'express';
import { JoinRequestController } from '../controllers/joinRequestController.js';
import { authenticateSupabaseUser, authorizeRoles } from '../middleware/auth.js';

const router = Router();

// Player retrieves their own join requests (only PLAYER)
router.get('/me', authenticateSupabaseUser, authorizeRoles('PLAYER'), JoinRequestController.getMyRequests);

// Player takes back a request that has no answer yet (only PLAYER)
router.delete('/:id', authenticateSupabaseUser, authorizeRoles('PLAYER'), JoinRequestController.cancelRequest);

// Captain decides on a join request: ACCEPT or REJECT (only TEAM_CAPTAIN)
router.patch('/:id', authenticateSupabaseUser, authorizeRoles('TEAM_CAPTAIN'), JoinRequestController.updateRequestStatus);

export default router;
