import { parseId } from './helpers.js';
import { captureClaimantPrint, getLabOverview, resetLab, runExamination } from '../services/forensicLab.js';

// GET /api/items/:id/lab (staff)
export async function overview(req, res) {
  res.json(await getLabOverview(parseId(req.params.id, 'item id')));
}

// POST /api/items/:id/lab/capture/:claimId (staff) body: { consent: true }
export async function capture(req, res) {
  const result = await captureClaimantPrint(parseId(req.params.id, 'item id'), parseId(req.params.claimId, 'claim id'), req.user, req.body?.consent);
  res.status(201).json(result);
}

// POST /api/items/:id/lab/examine (staff)
export async function examine(req, res) {
  res.status(201).json(await runExamination(parseId(req.params.id, 'item id'), req.user));
}

// POST /api/items/:id/lab/reset (staff)
export async function reset(req, res) {
  res.json(await resetLab(parseId(req.params.id, 'item id'), req.user));
}
