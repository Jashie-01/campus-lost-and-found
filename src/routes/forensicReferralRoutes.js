import { Router } from 'express';
import * as forensicReferrals from '../controllers/forensicReferralController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireRole('staff'));
router.get('/calendar-status', forensicReferrals.calendarStatus);
router.post('/calendar-sync', forensicReferrals.syncAllCalendar);
router.get('/referrals', forensicReferrals.list);
router.post('/referrals/:referralId/calendar-sync', forensicReferrals.syncCalendar);

export default router;
