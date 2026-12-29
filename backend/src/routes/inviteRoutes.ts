import { Router } from 'express';
import { MatchLifecycleController } from '../controllers/matchLifecycleController.js';
import { authenticateSupabaseUser, authorizeRoles } from '../middleware/auth.js';

const router = Router();
router.use(authenticateSupabaseUser, authorizeRoles('PLAYER'));

router.get('/active', MatchLifecycleController.activeInvites);
router.post('/:id/open', MatchLifecycleController.openInvite);
router.post('/:id/join', MatchLifecycleController.joinInvite);
router.post('/:id/decline', MatchLifecycleController.declineInvite);

export default router;
