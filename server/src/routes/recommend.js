import { Router } from 'express';
import { asyncRoute } from '../lib/route-utils.js';
import { recommend } from '../services/movies.js';

const router = Router();
router.get('/', asyncRoute(async (req, res) => res.json(await recommend(req.query))));
export default router;
