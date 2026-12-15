import { Router } from 'express';
import * as items from '../controllers/itemController.js';
import { createClaim } from '../controllers/claimController.js';
import * as forensics from '../controllers/forensicController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { uploadPhoto } from '../middleware/upload.js';

const router = Router();
router.use(requireAuth);

router.get('/', items.listItems);
router.get('/mine', items.listMyItems);
router.get('/:id', items.getItem);
router.post('/', uploadPhoto, items.createItem);
router.put('/:id', requireRole('staff'), uploadPhoto, items.updateItem);
router.patch('/:id/status', requireRole('staff'), items.changeStatus);
router.delete('/:id', requireRole('staff'), items.deleteItem);
router.post('/:id/claims', requireRole('student', 'faculty'), createClaim);
router.get('/:id/forensics', requireRole('staff'), forensics.overview);
router.post('/:id/forensics/request', requireRole('staff'), forensics.request);
router.post('/:id/forensics/lift', requireRole('staff'), forensics.lift);
export default router;
