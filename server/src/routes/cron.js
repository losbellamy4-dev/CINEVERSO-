import { Router } from 'express';
import { config } from '../config.js';
import { recentLog } from '../db.js';
import { runJob, listJobs } from '../jobs/registry.js';
import { asyncRoute, requireBearer } from '../lib/route-utils.js';

const router = Router();
const auth = requireBearer(() => config.cronSecret, 'CRON_SECRET');

router.post('/cron/:job', auth, asyncRoute(async (req, res) => {
  const name = req.params.job;
  const names = listJobs().map((j) => j.name);
  if (name !== 'all' && !names.includes(name)) return res.status(404).json({ error: `Tarea desconocida: ${name}. Disponibles: ${names.join(', ')}, all` });
  const targets = name === 'all' ? names : [name];
  const run = async () => { const results = {}; for (const n of targets) results[n] = await runJob(n); return results; };
  if (req.query.async === '1' || req.query.async === 'true') {
    run().catch((err) => console.error('[cron]', err.message));
    return res.status(202).json({ ok: true, started: targets });
  }
  const results = await run();
  const ok = Object.values(results).every((r) => r.ok || r.skipped);
  res.status(ok ? 200 : 207).json({ ok, results });
}));

router.get('/sync/log', (req, res) => {
  res.json(recentLog(50).map((r) => {
    let details = null;
    try { details = r.details ? JSON.parse(r.details) : null; } catch { details = null; }
    return { id: r.id, job: r.job, startedAt: r.started_at, finishedAt: r.finished_at, status: r.status, items: r.items, error: r.error, details };
  }));
});

export default router;
