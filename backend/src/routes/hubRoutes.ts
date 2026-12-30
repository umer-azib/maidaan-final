import { Router } from 'express';
import { SlotController } from '../controllers/slotController.js';
import { VenueController } from '../controllers/venueController.js';
import { HubCourtController } from '../controllers/hubCourtController.js';
import { HubVerificationController } from '../controllers/hubVerificationController.js';
import { HubDashboardController } from '../controllers/hubDashboardController.js';
import { authenticateSupabaseUser, authorizeRoles } from '../middleware/auth.js';
import { requireOwnVenue } from '../middleware/venue.js';

const router = Router();
const owner = [authenticateSupabaseUser, authorizeRoles('HUB_OWNER'), requireOwnVenue];
router.get('/venues', ...owner, VenueController.mine);
router.post('/venues', ...owner, VenueController.addVenue);
router.get('/venue', ...owner, VenueController.own);
router.put('/venue', ...owner, VenueController.saveVenue);
router.post('/spaces', ...owner, VenueController.saveSpace);
router.put('/spaces/:id', ...owner, VenueController.saveSpace);
router.delete('/spaces/:id', ...owner, VenueController.deleteSpace);
router.post('/slots', ...owner, VenueController.saveSlot);
router.put('/slots/:id', ...owner, VenueController.saveSlot);
router.delete('/slots/:id', ...owner, VenueController.deleteSlot);
router.get('/schedule', ...owner, SlotController.schedule);
router.put('/schedule', ...owner, SlotController.saveSchedule);
router.post('/photos', ...owner, VenueController.uploadPhoto);

// Hub Dashboard Aggregated Summary (Strictly HUB_OWNER role required)
router.get(
  '/dashboard',
  ...owner,
  HubDashboardController.getDashboardSummary
);

// Hub Owner Venue Profile Endpoints (Strictly HUB_OWNER role required)
router.get(
  '/profile',
  ...owner,
  HubDashboardController.getProfile
);

router.patch(
  '/profile',
  ...owner,
  HubDashboardController.updateProfile
);

// Hub Verification Status & Request Endpoints (Strictly HUB_OWNER role required)
router.get(
  '/verification',
  ...owner,
  HubVerificationController.getVerificationStatus
);

router.post(
  '/verification-request',
  ...owner,
  HubVerificationController.submitVerificationRequest
);

// Hub Court Management Endpoints (Strictly HUB_OWNER role required)
router.get(
  '/courts',
  ...owner,
  HubCourtController.getOwnerCourts
);

router.post(
  '/courts',
  ...owner,
  HubCourtController.createCourt
);

router.patch(
  '/courts/:id',
  ...owner,
  HubCourtController.updateCourt
);

router.delete(
  '/courts/:id',
  ...owner,
  HubCourtController.deleteCourt
);

export default router;
