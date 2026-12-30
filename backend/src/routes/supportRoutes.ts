import { Router } from 'express';
import { SupportController } from '../controllers/supportController.js';
import { authenticateSupabaseUser } from '../middleware/auth.js';

const router = Router();
router.use(authenticateSupabaseUser);
router.post('/', SupportController.create);
router.get('/', SupportController.mine);
router.get('/:id', SupportController.details);

export default router;
