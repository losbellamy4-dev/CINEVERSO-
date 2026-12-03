import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import { asyncRoute, requireBearer } from '../lib/route-utils.js';
import { reportComment, listModeration, moderateComment } from '../services/comments.js';

const router = Router();
const reportLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Demasiadas denuncias en poco tiempo. Inténtalo más tarde.' } });
const admin = requireBearer(() => config.adminToken, 'ADMIN_TOKEN');

router.post('/comments/:id(\\d+)/report', reportLimiter, asyncRoute(async (req, res) => {
  res.json(reportComment(req.params.id, req.ip, req.body?.reason));
}));

router.get('/admin/comments', admin, asyncRoute(async (req, res) => {
  res.json(listModeration({ all: req.query.status === 'all' }));
}));

router.post('/admin/comments/:id(\\d+)/moderate', admin, asyncRoute(async (req, res) => {
  res.json(moderateComment(req.params.id, req.body?.action));
}));

export default router;
