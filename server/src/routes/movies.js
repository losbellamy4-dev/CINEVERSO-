import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncRoute } from '../lib/route-utils.js';
import { discoverMovies, getMovieDetail, getProviders, getReviews } from '../services/movies.js';
import { createComment } from '../services/comments.js';

const router = Router();

export const commentLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, limit: 5, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Has publicado demasiados comentarios. Inténtalo de nuevo dentro de unos minutos.' },
});

router.get('/discover', asyncRoute(async (req, res) => {
  const q = { ...req.query };
  if (q.keywords && !Array.isArray(q.keywords)) q.keywords = String(q.keywords).split(',');
  res.json(await discoverMovies(q));
}));

router.get('/:id(\\d+)', asyncRoute(async (req, res) => res.json(await getMovieDetail(req.params.id))));
router.get('/:id(\\d+)/providers', asyncRoute(async (req, res) => res.json(await getProviders(req.params.id))));
router.get('/:id(\\d+)/reviews', asyncRoute(async (req, res) => res.json(await getReviews(req.params.id))));

router.post('/:id(\\d+)/comments', commentLimiter, asyncRoute(async (req, res) => {
  try {
    const c = createComment(req.params.id, req.body || {}, req.ip);
    res.status(201).json(c);
  } catch (err) {
    if (err.honeypot) return res.status(400).json({ error: 'No se pudo publicar el comentario.' });
    if (err.code === 'VALIDATION') return res.status(err.status || 400).json({ error: err.message });
    throw err;
  }
}));

router.get('/:id', (req, res) => res.status(400).json({ error: 'Identificador de película no válido.' }));

export default router;
