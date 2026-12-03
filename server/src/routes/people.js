import { Router } from 'express';
import { asyncRoute } from '../lib/route-utils.js';
import { getPerson, searchPeople } from '../services/movies.js';

const router = Router();
router.get('/', asyncRoute(async (req, res) => res.json(await searchPeople(req.query.q || ''))));
router.get('/:id(\\d+)', asyncRoute(async (req, res) => res.json(await getPerson(req.params.id))));
router.get('/:id', (req, res) => res.status(400).json({ error: 'Identificador de persona no válido.' }));
export default router;
