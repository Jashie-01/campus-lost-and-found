import { Router } from 'express';
import { getCategories, getLocations, getStatuses, getSystemStatus } from '../controllers/lookupController.js';

const router = Router();
router.get('/categories', getCategories);
router.get('/locations', getLocations);
router.get('/statuses', getStatuses);
router.get('/status', getSystemStatus);
export default router;
