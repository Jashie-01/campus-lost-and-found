import { Router } from 'express';
import * as claims from '../controllers/claimController.js';
import * as forensics from '../controllers/forensicController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/', claims.listClaims);
router.post('/release', requireRole('staff'), claims.releaseByCode);
router.get('/:id', claims.getClaim);
router.get('/:id/qr', claims.getClaimQr);
router.post('/:id/simulated-scan', requireRole('student', 'faculty'), forensics.scan);
router.patch('/:id/decision', requireRole('staff'), claims.decideClaim);
router.delete('/:id', requireRole('student', 'faculty'), claims.withdrawClaim);
export default router;
