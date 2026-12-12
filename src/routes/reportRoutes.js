import { Router } from 'express';
import { agingReport, summary } from '../controllers/reportController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireRole('staff'));
router.get('/aging', agingReport);
router.get('/summary', summary);
export default router;
