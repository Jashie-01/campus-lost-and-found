import { Router } from 'express';
import * as items from '../controllers/itemController.js';
import { createClaim } from '../controllers/claimController.js';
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
export default router;
