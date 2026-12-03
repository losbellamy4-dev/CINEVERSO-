import { Router } from 'express';
import { asyncRoute } from '../lib/route-utils.js';
import { searchAll } from '../services/movies.js';

const router = Router();
router.get('/', asyncRoute(async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length > 200) return res.status(400).json({ error: 'La búsqueda es demasiado larga (máximo 200 caracteres).' });
  res.json(await searchAll(q, { limit: Number(req.query.limit) || 12 }));
}));
export default router;
