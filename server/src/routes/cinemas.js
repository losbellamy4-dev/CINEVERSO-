// /api/cinemas — cines de España (OpenStreetMap/Wikidata) y sesiones verificadas por proveedores autorizados.
import { Router } from 'express';
import { searchCinemas, getCinema, listRegions, datasetMeta } from '../services/cinemas.js';
import { getShowtimes } from '../services/showtimes.js';

const router = Router();
const str = (v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 120) : undefined);
const decodeId = (id) => { try { return decodeURIComponent(id); } catch { return id; } };

router.get('/', (req, res) => {
  const q = req.query;
  const { total, results } = searchCinemas({
    q: str(q.q), city: str(q.city), province: str(q.province), region: str(q.region), postcode: str(q.postcode),
    lat: q.lat != null && q.lat !== '' ? Number(q.lat) : undefined, lon: q.lon != null && q.lon !== '' ? Number(q.lon) : undefined,
    radius: q.radius ? Number(q.radius) : 25, limit: q.limit ? Number(q.limit) : 50,
  });
  const meta = datasetMeta();
  res.json({ count: results.length, total, updatedAt: meta.updatedAt, source: meta.source, stale: meta.stale, results });
});

router.get('/regions', (req, res) => res.json(listRegions()));

router.get('/:id/showtimes', async (req, res) => {
  const cinema = getCinema(decodeId(req.params.id));
  if (!cinema) return res.status(404).json({ error: 'Cine no encontrado.' });
  res.json(await getShowtimes(cinema, str(req.query.date)));
});

router.get('/:id', async (req, res) => {
  const cinema = getCinema(decodeId(req.params.id));
  if (!cinema) return res.status(404).json({ error: 'Cine no encontrado.' });
  res.json({ ...cinema, showtimes: await getShowtimes(cinema) });
});

export default router;
