import { Router } from 'express';
import { config, isTmdbConfigured } from '../config.js';
import { kvGet, kvUpdatedAt, lastSuccess } from '../db.js';
import { listJobs } from '../jobs/registry.js';
import { asyncRoute } from '../lib/route-utils.js';
import { tmdb, TMDB_NOT_CONFIGURED_MESSAGE } from '../services/tmdb.js';
import { localCount } from '../services/movies.js';

const router = Router();
let tmdbCheck = { at: 0, value: null };

async function tmdbStatus() {
  if (!isTmdbConfigured()) return { configured: false, ok: false, error: TMDB_NOT_CONFIGURED_MESSAGE };
  if (tmdbCheck.value && Date.now() - tmdbCheck.at < 5 * 60 * 1000) return tmdbCheck.value;
  let value;
  try { await tmdb('/configuration', { language: null }, { timeoutMs: 5000, retries: 0 }); value = { configured: true, ok: true }; }
  catch (err) { value = { configured: true, ok: false, error: err.message }; }
  tmdbCheck = { at: Date.now(), value };
  return value;
}

async function ollamaStatus() {
  try {
    const mod = await import('../services/ollama.js');
    if (typeof mod.getStatus === 'function') {
      const s = await mod.getStatus();
      return { available: Boolean(s?.available), url: s?.url || config.ollamaUrl, models: (s?.models || []).map((m) => (typeof m === 'string' ? m : m.name)).filter(Boolean) };
    }
  } catch { /* módulo opcional */ }
  try {
    const res = await fetch(`${config.ollamaUrl}/api/tags`, { signal: AbortSignal.timeout(1500) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return { available: true, url: config.ollamaUrl, models: (data.models || []).map((m) => m.name) };
  } catch {
    return { available: false, url: config.ollamaUrl, models: [] };
  }
}

async function showtimesStatus() {
  try {
    const mod = await import('../services/showtimes.js');
    if (typeof mod.listProviders === 'function') {
      const list = await mod.listProviders();
      return { providers: (list || []).map((p) => ({ name: p.name, configured: Boolean(p.configured) })) };
    }
  } catch { /* módulo opcional */ }
  return { providers: [
    { name: 'MovieGlu', configured: Boolean(config.movieglu.client && config.movieglu.apiKey && config.movieglu.authorization) },
    { name: 'International Showtimes', configured: Boolean(config.isapiKey) },
  ] };
}

function dataset(key, { maxAgeMs, source, job, countFallback } = {}) {
  const ds = kvGet(key);
  let updatedAt = ds?.updatedAt || kvUpdatedAt(key) || null;
  let count = ds?.count ?? null;
  if (!updatedAt && job) { const ls = lastSuccess(job); if (ls) { updatedAt = ls.finished_at; count = count ?? ls.items; } }
  if (countFallback) count = countFallback();
  const stale = !updatedAt || (maxAgeMs ? Date.now() - Date.parse(updatedAt) > maxAgeMs : false);
  return { updatedAt, count: count ?? 0, stale, source: ds?.source || source || null };
}

router.get('/', asyncRoute(async (req, res) => {
  const H = 3600 * 1000;
  const [tmdbS, ollama, showtimes] = await Promise.all([tmdbStatus(), ollamaStatus(), showtimesStatus()]);
  const catalog = dataset('dataset:catalog', { maxAgeMs: 48 * H, source: 'TMDB discover (índice local)', job: 'catalog', countFallback: localCount });
  const cur = kvGet('catalog:cursor');
  if (cur) catalog.cursor = cur;
  res.json({
    tmdb: tmdbS,
    ollama,
    showtimes,
    datasets: {
      nowPlaying: dataset('dataset:nowPlaying', { maxAgeMs: 2 * H, source: 'TMDB now_playing (región ES)' }),
      upcoming: dataset('dataset:upcoming', { maxAgeMs: 2 * H, source: 'TMDB upcoming (región ES)' }),
      trending: dataset('dataset:trending', { maxAgeMs: 3 * H, source: 'TMDB trending (semana)' }),
      catalog,
      providers: dataset('dataset:providers', { maxAgeMs: 48 * H, source: 'JustWatch vía TMDB (región ES)' }),
      cinemas: dataset('dataset:cinemas', { maxAgeMs: 8 * 24 * H, source: 'OpenStreetMap / Wikidata', job: 'cinemas' }),
      reviews: dataset('dataset:reviews', { maxAgeMs: 24 * H, source: 'TMDB reviews' }),
      showtimes: dataset('dataset:showtimes', { maxAgeMs: 24 * H, source: null, job: 'showtimes' }),
    },
    jobs: listJobs(),
    serverTime: new Date().toISOString(),
  });
}));

export default router;
