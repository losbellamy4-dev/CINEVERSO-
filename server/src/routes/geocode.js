// Geocodificación (solo España) con Nominatim de OpenStreetMap, cacheada 30 días.
import { Router } from 'express';
import { cached } from '../db.js';
import { config } from '../config.js';
import { fetchJson } from '../lib/http.js';
import { normalize } from '../lib/text.js';

/** Devuelve { lat, lon, displayName, city, province } o null si no se encuentra. */
export async function geocode(q) {
  const query = String(q || '').trim().slice(0, 200);
  if (!query) return null;
  const key = `geocode:${normalize(query)}`;
  const { value } = await cached(key, 30 * 86400, async () => {
    const url = `https://nominatim.openstreetmap.org/search?${new URLSearchParams({
      q: query, countrycodes: 'es', format: 'jsonv2', addressdetails: '1', limit: '1', 'accept-language': 'es',
    })}`;
    const data = await fetchJson(url, { headers: { 'User-Agent': config.userAgent, 'Accept-Language': 'es' }, timeoutMs: 10000, retries: 1 });
    const hit = Array.isArray(data) ? data[0] : null;
    if (!hit) return { notFound: true };
    const a = hit.address || {};
    return {
      lat: Number(hit.lat), lon: Number(hit.lon), displayName: hit.display_name,
      city: a.city || a.town || a.village || a.municipality || a.hamlet || null,
      province: a.province || a.state_district || a.county || a.state || null,
    };
  });
  return value?.notFound ? null : value;
}

const router = Router();
router.get('/', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.status(400).json({ error: 'Falta el parámetro q (lugar a buscar).' });
  try {
    const r = await geocode(q);
    if (!r) return res.status(404).json({ error: `No se ha encontrado «${q}» en España.` });
    res.json(r);
  } catch (err) {
    res.status(502).json({ error: 'No se pudo consultar el servicio de geocodificación (Nominatim/OpenStreetMap).', detail: err.message });
  }
});
export default router;
