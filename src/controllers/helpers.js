import { badRequest } from '../utils/httpError.js';

export function parseId(value, label = 'id') {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw badRequest(`Invalid ${label}.`);
  return id;
}

// Removes fields a user may not see, e.g. withoutKeys(item, ['private_details']).
export const withoutKeys = (obj, keys) => Object.fromEntries(Object.entries(obj).filter(([key]) => !keys.includes(key)));
