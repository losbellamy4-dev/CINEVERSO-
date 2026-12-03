// Tareas de sincronización incremental con TMDB (registradas en el planificador interno).
import { db, kvGet, kvSet, cacheInvalidate } from '../db.js';
import { registerJob } from '../jobs/registry.js';
import { tmdb, assertTmdb, summaries, MIN_YEAR } from './tmdb.js';
import {
  getNowPlayingES, getUpcomingES, getTrending, getPopularES, getMovieDetail, getProviders, getExternalReviews, upsertMovies, localCount, listProvidersES,
} from './movies.js';

const MIN = 60 * 1000;
const PAGES_PER_RUN = Number(process.env.CATALOG_PAGES_PER_RUN || 100);
const TIERS = [20, 100, 500]; // pasadas: primero las páginas más populares de cada año, luego más profundidad

registerJob({
  name: 'nowplaying', every: 30 * MIN, initialDelay: 4000,
  description: 'Cartelera y próximos estrenos en España (TMDB now_playing/upcoming, región ES)',
  run: async () => {
    assertTmdb();
    const np = await getNowPlayingES({ force: true });
    const up = await getUpcomingES({ force: true });
    return { items: np.length + up.length, details: { nowPlaying: np.length, upcoming: up.length } };
  },
});

registerJob({
  name: 'trending', every: 60 * MIN, initialDelay: 6000,
  description: 'Tendencias de la semana (TMDB trending)',
  run: async () => {
    assertTmdb();
    const t = await getTrending({ force: true });
    const p = await getPopularES().catch(() => []);
    return { items: t.length, details: { trending: t.length, popular: p.length } };
  },
});

registerJob({
  name: 'catalog', every: 24 * 60 * MIN, initialDelay: 20000,
  description: `Importación incremental del catálogo TMDB por años (${MIN_YEAR}→hoy) al índice local de búsqueda`,
  run: async () => {
    assertTmdb();
    const currentYear = new Date().getFullYear();
    const cur = kvGet('catalog:cursor', { year: MIN_YEAR, page: 1, pass: 0 });
    let { year, page, pass = 0 } = cur;
    let pages = 0; let imported = 0;
    while (pages < PAGES_PER_RUN) {
      const r = await tmdb('/discover/movie', {
        sort_by: 'popularity.desc', include_adult: false, include_video: false, page,
        'primary_release_date.gte': `${year}-01-01`, 'primary_release_date.lte': `${year}-12-31`,
      });
      pages++;
      imported += upsertMovies(summaries(r.results));
      const lastPage = Math.min(r.total_pages || 1, TIERS[Math.min(pass, TIERS.length - 1)], 500);
      if (page >= lastPage) {
        year++; page = pass === 0 ? 1 : TIERS[Math.min(pass - 1, TIERS.length - 1)] + 1;
        if (year > currentYear) { year = MIN_YEAR; pass = pass >= TIERS.length - 1 ? 0 : pass + 1; page = pass === 0 ? 1 : TIERS[pass - 1] + 1; }
      } else page++;
      kvSet('catalog:cursor', { year, page, pass });
    }
    const count = localCount();
    kvSet('dataset:catalog', { updatedAt: new Date().toISOString(), count, cursor: { year, page, pass }, source: 'TMDB discover (índice local)' });
    return { items: imported, details: { pages, imported, total: count, cursor: { year, page, pass } } };
  },
});

registerJob({
  name: 'changes', every: 24 * 60 * MIN, initialDelay: 30000,
  description: 'Cambios de TMDB en las últimas 24 h: invalida y refresca fichas del índice local',
  run: async () => {
    assertTmdb();
    const end = new Date(); const start = new Date(Date.now() - 24 * 60 * MIN);
    const fmt = (d) => d.toISOString().slice(0, 10);
    const changed = new Set();
    let page = 1; let total = 1;
    do {
      const r = await tmdb('/movie/changes', { start_date: fmt(start), end_date: fmt(end), page, language: null });
      total = Math.min(r.total_pages || 1, 30);
      for (const x of r.results || []) if (x.id && !x.adult) changed.add(x.id);
      page++;
    } while (page <= total);
    const ids = [...changed];
    const local = [];
    const st = db.prepare('SELECT id, popularity FROM movies WHERE id = ?');
    for (const id of ids) { const row = st.get(id); if (row) local.push(row); }
    for (const { id } of local) cacheInvalidate(`movie:${id}:`);
    const refresh = local.sort((a, b) => b.popularity - a.popularity).slice(0, 30);
    let refreshed = 0;
    for (const { id } of refresh) { try { await getMovieDetail(id); refreshed++; } catch { /* siguiente */ } }
    return { items: local.length, details: { changedInTmdb: ids.length, invalidated: local.length, refreshed } };
  },
});

registerJob({
  name: 'providers', every: 24 * 60 * MIN, initialDelay: 40000,
  description: 'Disponibilidad en plataformas (España) de las ~150 películas más relevantes',
  run: async () => {
    assertTmdb();
    await listProvidersES().catch(() => null);
    const np = kvGet('dataset:nowPlaying')?.ids || [];
    const tr = kvGet('dataset:trending')?.ids || [];
    const top = db.prepare('SELECT id FROM movies ORDER BY popularity DESC LIMIT 150').all().map((r) => r.id);
    const ids = [...new Set([...np, ...tr, ...top])].slice(0, 150);
    let available = 0; let done = 0;
    for (const id of ids) {
      cacheInvalidate(`movie:${id}:providers`);
      try { const p = await getProviders(id); done++; if (p.available) available++; } catch (err) { if (err.code === 'TMDB_AUTH') throw err; }
    }
    kvSet('dataset:providers', { updatedAt: new Date().toISOString(), count: done, available, source: 'JustWatch vía TMDB (región ES)' });
    return { items: done, details: { checked: done, available } };
  },
});

registerJob({
  name: 'reviews', every: 12 * 60 * MIN, initialDelay: 50000,
  description: 'Reseñas TMDB (es/en) de la cartelera actual',
  run: async () => {
    assertTmdb();
    const ids = kvGet('dataset:nowPlaying')?.ids || (await getNowPlayingES()).map((m) => m.id);
    let total = 0; let movies = 0;
    for (const id of ids.slice(0, 80)) {
      cacheInvalidate(`movie:${id}:reviews:`);
      try { total += (await getExternalReviews(id)).length; movies++; } catch (err) { if (err.code === 'TMDB_AUTH') throw err; }
    }
    kvSet('dataset:reviews', { updatedAt: new Date().toISOString(), count: total, movies, source: 'TMDB reviews' });
    return { items: total, details: { movies, reviews: total } };
  },
});
