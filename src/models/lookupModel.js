import { query, queryOne } from '../db/index.js';

const parseCategory = (row) => row && { ...row, questions: JSON.parse(row.questions) };

export const listCategories = async () => (await query('SELECT * FROM categories ORDER BY name')).map(parseCategory);
export const findCategory = async (id) => parseCategory(await queryOne('SELECT * FROM categories WHERE id = $1', [id]));
export const listLocations = () => query('SELECT * FROM locations ORDER BY name');
export const findLocation = (id) => queryOne('SELECT * FROM locations WHERE id = $1', [id]);
