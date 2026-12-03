import { Router } from 'express';
import { asyncRoute } from '../lib/route-utils.js';
import { getHome } from '../services/movies.js';

const router = Router();
router.get('/', asyncRoute(async (req, res) => res.json(await getHome())));
export default router;
