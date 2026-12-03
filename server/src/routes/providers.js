import { Router } from 'express';
import { asyncRoute } from '../lib/route-utils.js';
import { listProvidersES } from '../services/movies.js';

const router = Router();
router.get('/', asyncRoute(async (req, res) => res.json(await listProvidersES())));
export default router;
