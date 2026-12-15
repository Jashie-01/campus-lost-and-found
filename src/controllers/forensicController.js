import { parseId } from './helpers.js';
import { getForensicsOverview, performSimulatedLift, recordSimulatedScan, requestSimulatedCheck } from '../services/forensicLift.js';

export async function overview(req, res) {
  res.json(await getForensicsOverview(parseId(req.params.id, 'item id')));
}

export async function request(req, res) {
  res.json(await requestSimulatedCheck(parseId(req.params.id, 'item id'), req.user.id));
}

export async function lift(req, res) {
  res.status(201).json({ result: await performSimulatedLift(parseId(req.params.id, 'item id'), req.user) });
}

export async function scan(req, res) {
  const result = await recordSimulatedScan(parseId(req.params.id, 'claim id'), req.user, req.body?.acknowledged);
  res.status(201).json(result);
}
