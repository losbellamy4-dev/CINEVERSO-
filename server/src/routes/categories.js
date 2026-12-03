import { Router } from 'express';
import { asyncRoute } from '../lib/route-utils.js';
import { listCategories, getCategory } from '../services/movies.js';

const router = Router();
router.get('/', asyncRoute(async (req, res) => res.json(await listCategories())));
router.get('/:slug', asyncRoute(async (req, res) => {
  res.json(await getCategory(req.params.slug, { page: Number(req.query.page) || 1, sort: req.query.sort }));
}));
export default router;
