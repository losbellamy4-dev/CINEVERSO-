// Servicio de películas: descubrimiento, ficha, proveedores, reseñas, personas, portada, categorías,
// recomendador y BUSCADOR TOLERANTE A ERRATAS (índice local SQLite FTS5 + TMDB + corrección + semántica).
import { db, kvGet, kvSet, cached, cacheInvalidate } from '../db.js';
import { config, isTmdbConfigured as cfgTmdb } from '../config.js';
import { normalize, levenshtein, fuzzyScore, keywords as kwds, STOPWORDS_ES } from '../lib/text.js';
import { CATEGORIES, CATEGORY_BY_SLUG, CATEGORY_SYNONYMS, ES_PLATFORMS, CATALOG_START_DATE } from '../../../shared/categories.js';
import {
  tmdb, assertTmdb, toSummary, summaries, inCatalog, toPerson, toProvidersES, toReview, toDetail, img, platformOf, MIN_YEAR,
} from './tmdb.js';
import { listComments, commentStats } from './comments.js';

export const isTmdbConfigured = cfgTmdb;
const H = 3600;
const today = () => new Date().toISOString().slice(0, 10);
const withMeta = (arr, meta) => Object.assign(arr, meta); // array con updatedAt/stale (no se serializan)

// ───────────────────────── Índice local (sin duplicados) ─────────────────────────
db.exec(`
CREATE TABLE IF NOT EXISTS movies (
  id INTEGER PRIMARY KEY, title TEXT, original_title TEXT, alt_titles TEXT, year INTEGER, overview TEXT,
  popularity REAL, json TEXT, updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_movies_pop ON movies(popularity DESC);
CREATE VIRTUAL TABLE IF NOT EXISTS movies_fts USING fts5(title, original_title, alt_titles, overview, tokenize='unicode61 remove_diacritics 2');
`);
const stUpsert = db.prepare(`INSERT INTO movies(id, title, original_title, alt_titles, year, overview, popularity, json, updated_at)
  VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET title = excluded.title, original_title = excluded.original_title,
  alt_titles = CASE WHEN excluded.alt_titles <> '' THEN excluded.alt_titles ELSE movies.alt_titles END, year = excluded.year,
  overview = CASE WHEN excluded.overview <> '' THEN excluded.overview ELSE movies.overview END,
  popularity = excluded.popularity, json = excluded.json, updated_at = excluded.updated_at`);
const stAlt = db.prepare('SELECT alt_titles, overview FROM movies WHERE id = ?');
const stFtsDel = db.prepare('DELETE FROM movies_fts WHERE rowid = ?');
const stFtsIns = db.prepare('INSERT INTO movies_fts(rowid, title, original_title, alt_titles, overview) VALUES(?, ?, ?, ?, ?)');

/** Inserta/actualiza resúmenes en el índice local. altTitles: { [id]: string[] } opcional. */
export function upsertMovies(list, altTitles = {}) {
  const items = (list || []).filter((m) => m && m.id && inCatalog(m));
  if (!items.length) return 0;
  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    for (const m of items) {
      const alts = (altTitles[m.id] || []).join(' | ');
      const prev = stAlt.get(m.id);
      stUpsert.run(m.id, m.title, m.originalTitle, alts, m.year, m.overview || '', m.popularity || 0, JSON.stringify(m), now);
      stFtsDel.run(m.id);
      stFtsIns.run(m.id, m.title, m.originalTitle, alts || prev?.alt_titles || '', m.overview || prev?.overview || '');
    }
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
  return items.length;
}
export const localCount = () => db.prepare('SELECT COUNT(*) AS c FROM movies').get().c;
const localTitle = (id) => db.prepare('SELECT title FROM movies WHERE id = ?').get(Number(id))?.title || null;
const localSummary = (id) => { const r = db.prepare('SELECT json FROM movies WHERE id = ?').get(Number(id)); return r ? JSON.parse(r.json) : null; };

// ───────────────────────── Palabras clave TMDB (nombre → id, cacheado) ─────────────────────────
export async function resolveKeywordIds(names = [], { loose = false } = {}) {
  const ids = [];
  for (const name of names) {
    const key = `kw:${normalize(name)}${loose ? ':loose' : ''}`;
    let hit = kvGet(key);
    if (!hit || (hit.id == null && Date.now() - Date.parse(hit.at) > 7 * 24 * H * 1000)) {
      try {
        const res = await tmdb('/search/keyword', { query: name, language: null });
        const exact = (res.results || []).find((k) => normalize(k.name) === normalize(name));
        const chosen = exact || (loose ? (res.results || [])[0] : null);
        hit = { id: chosen?.id ?? null, name: chosen?.name ?? null, at: new Date().toISOString() };
        kvSet(key, hit);
      } catch (err) { if (err.code === 'TMDB_NOT_CONFIGURED') throw err; hit = null; }
    }
    if (hit?.id) ids.push(hit.id);
  }
  return [...new Set(ids)];
}

// ───────────────────────── Discover ─────────────────────────
const csv = (v) => (Array.isArray(v) ? v : String(v ?? '').split(',')).map((s) => String(s).trim()).filter(Boolean);
const num = (v) => (v === undefined || v === null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const SORTS = { popularity: 'popularity.desc', rating: 'vote_average.desc', date: 'primary_release_date.desc', title: 'original_title.asc', votes: 'vote_count.desc' };
const VALID_SORTS = new Set(['popularity.desc', 'popularity.asc', 'vote_average.desc', 'vote_average.asc', 'primary_release_date.desc', 'primary_release_date.asc', 'original_title.asc', 'original_title.desc', 'vote_count.desc', 'vote_count.asc', 'revenue.desc', 'title.asc']);

/** Convierte parámetros de /api/movies/discover en parámetros TMDB /discover/movie. */
export async function buildDiscoverParams(params = {}) {
  const p = { include_adult: false, include_video: false, 'primary_release_date.gte': CATALOG_START_DATE };
  let categorySort = null;
  if (params.category) {
    const cat = CATEGORY_BY_SLUG[params.category];
    if (!cat) throw Object.assign(new Error(`Categoría desconocida: ${params.category}`), { status: 404, code: 'NOT_FOUND' });
    const { keywords: kw, sort_by: sb, ...rest } = cat.query;
    Object.assign(p, rest);
    categorySort = sb || null;
    if (kw?.length) {
      const ids = await resolveKeywordIds(kw);
      if (ids.length) p.with_keywords = ids.join('|');
    }
  }
  const genres = csv(params.genres);
  if (genres.length) p.with_genres = genres.join(params.genresMode === 'or' ? '|' : ',');
  const decade = num(params.decade);
  let yearFrom = num(params.yearFrom), yearTo = num(params.yearTo);
  if (decade && yearFrom == null && yearTo == null) { yearFrom = Math.floor(decade / 10) * 10; yearTo = yearFrom + 9; }
  if (yearFrom != null) p['primary_release_date.gte'] = `${Math.max(MIN_YEAR, Math.trunc(yearFrom))}-01-01`;
  if (yearTo != null) p['primary_release_date.lte'] = `${Math.max(MIN_YEAR, Math.trunc(yearTo))}-12-31`;
  if (p['primary_release_date.gte'] < CATALOG_START_DATE) p['primary_release_date.gte'] = CATALOG_START_DATE;
  if (num(params.runtimeMin) != null) p['with_runtime.gte'] = num(params.runtimeMin);
  if (num(params.runtimeMax) != null) p['with_runtime.lte'] = num(params.runtimeMax);
  if (num(params.minRating) != null) p['vote_average.gte'] = num(params.minRating);
  if (num(params.minVotes) != null) p['vote_count.gte'] = num(params.minVotes);
  const providers = csv(params.providers);
  if (providers.length) {
    p.with_watch_providers = providers.join('|');
    p.watch_region = config.tmdbRegion || 'ES';
  }
  const monet = csv(params.monetization).filter((m) => ['flatrate', 'rent', 'buy', 'free', 'ads'].includes(m));
  if (monet.length) { p.with_watch_monetization_types = monet.join('|'); p.watch_region = config.tmdbRegion || 'ES'; }
  if (params.language) p.with_original_language = String(params.language).toLowerCase().slice(0, 3);
  if (params.country) p.with_origin_country = String(params.country).toUpperCase().slice(0, 2);
  if (params.keywords) {
    const ids = await resolveKeywordIds(csv(params.keywords));
    if (ids.length) p.with_keywords = [p.with_keywords, ids.join('|')].filter(Boolean).join(',');
  }
  if (params.withKeywordIds) p.with_keywords = String(params.withKeywordIds);
  if (params.withoutGenres) p.without_genres = csv(params.withoutGenres).join(',');
  let sort = params.sort ? (SORTS[params.sort] || (VALID_SORTS.has(params.sort) ? params.sort : 'popularity.desc')) : (categorySort || 'popularity.desc');
  p.sort_by = sort;
  if (sort.startsWith('vote_average') && num(params.minVotes) == null) p['vote_count.gte'] = Math.max(200, Number(p['vote_count.gte']) || 0);
  if (sort.startsWith('primary_release_date.desc') && yearTo == null && !p['primary_release_date.lte']) p['primary_release_date.lte'] = today();
  p.page = Math.min(500, Math.max(1, Math.trunc(num(params.page) || 1)));
  return p;
}

/** Ejecuta /discover/movie (cache 6 h) → { page, totalPages, totalResults, results } */
export async function discoverRaw(p, ttl = 6 * H) {
  assertTmdb();
  const key = 'discover:' + JSON.stringify(Object.keys(p).sort().map((k) => [k, p[k]]));
  const { value, fetchedAt, stale } = await cached(key, ttl, () => tmdb('/discover/movie', p));
  const results = summaries(value.results);
  upsertMovies(results);
  return { page: value.page || p.page || 1, totalPages: Math.min(value.total_pages || 0, 500), totalResults: value.total_results || 0, results, updatedAt: fetchedAt, stale };
}

export async function discoverMovies(params = {}) {
  assertTmdb();
  const p = await buildDiscoverParams(params);
  return discoverRaw(p);
}

// ───────────────────────── Listas ES (cartelera, próximos, tendencias) ─────────────────────────
async function pagedList(path, params, pages) {
  const all = [];
  let totalPages = pages;
  for (let page = 1; page <= Math.min(pages, totalPages); page++) {
    const r = await tmdb(path, { ...params, page });
    totalPages = r.total_pages || 1;
    all.push(...(r.results || []));
  }
  return all;
}

export async function getNowPlayingES({ force = false } = {}) {
  assertTmdb();
  if (force) cacheInvalidate('list:nowplaying:ES');
  const { value, fetchedAt, stale } = await cached('list:nowplaying:ES', 30 * 60, async () => {
    const res = summaries(await pagedList('/movie/now_playing', { region: 'ES' }, 3));
    kvSet('dataset:nowPlaying', { updatedAt: new Date().toISOString(), count: res.length, ids: res.map((m) => m.id), source: 'TMDB now_playing (región ES)' });
    return res;
  });
  upsertMovies(value);
  return withMeta(value, { updatedAt: fetchedAt, stale });
}

export async function getUpcomingES({ force = false } = {}) {
  assertTmdb();
  if (force) cacheInvalidate('list:upcoming:ES');
  const { value, fetchedAt, stale } = await cached('list:upcoming:ES', 30 * 60, async () => {
    const t = today();
    const res = summaries(await pagedList('/movie/upcoming', { region: 'ES' }, 3))
      .filter((m) => m.releaseDate && m.releaseDate >= t).sort((a, b) => a.releaseDate.localeCompare(b.releaseDate));
    kvSet('dataset:upcoming', { updatedAt: new Date().toISOString(), count: res.length, ids: res.map((m) => m.id), source: 'TMDB upcoming (región ES)' });
    return res;
  });
  upsertMovies(value);
  return withMeta(value.filter((m) => m.releaseDate >= today()), { updatedAt: fetchedAt, stale });
}

export async function getTrending({ force = false } = {}) {
  assertTmdb();
  if (force) cacheInvalidate('list:trending:week');
  const { value, fetchedAt, stale } = await cached('list:trending:week', 60 * 60, async () => {
    const res = summaries(await pagedList('/trending/movie/week', {}, 2));
    kvSet('dataset:trending', { updatedAt: new Date().toISOString(), count: res.length, ids: res.map((m) => m.id), source: 'TMDB trending (semana)' });
    return res;
  });
  upsertMovies(value);
  return withMeta(value, { updatedAt: fetchedAt, stale });
}

export async function getPopularES() {
  assertTmdb();
  const { value, fetchedAt, stale } = await cached('list:popular:ES', 6 * H, async () => summaries(await pagedList('/movie/popular', { region: 'ES' }, 2)));
  upsertMovies(value);
  return withMeta(value, { updatedAt: fetchedAt, stale });
}

async function nowPlayingIdSet() {
  const ds = kvGet('dataset:nowPlaying');
  if (ds?.ids?.length && Date.now() - Date.parse(ds.updatedAt) < 6 * H * 1000) return new Set(ds.ids);
  try { return new Set((await getNowPlayingES()).map((m) => m.id)); } catch { return new Set(ds?.ids || []); }
}

// ───────────────────────── Ficha, proveedores, reseñas, personas ─────────────────────────
const APPEND = 'credits,videos,images,release_dates,keywords,alternative_titles,watch/providers,similar,recommendations,reviews';

export async function getMovieRaw(id) {
  assertTmdb();
  const mid = Number(id);
  if (!Number.isInteger(mid) || mid <= 0) throw Object.assign(new Error('Identificador de película no válido.'), { status: 400 });
  const r = await cached(`movie:${mid}:detail`, 6 * H, () => tmdb(`/movie/${mid}`, {
    append_to_response: APPEND, include_image_language: 'es,en,null', include_video_language: 'es,en,null',
  }));
  return r;
}

export async function getMovieDetail(id) {
  const { value, fetchedAt, stale } = await getMovieRaw(id);
  const detail = toDetail(value, { nowPlayingIds: await nowPlayingIdSet(), updatedAt: fetchedAt });
  upsertMovies([toSummary(value)], { [value.id]: detail.alternativeTitles });
  if (stale) detail.stale = true;
  return detail;
}

export async function getProviders(id) {
  assertTmdb();
  const mid = Number(id);
  const { value, fetchedAt } = await cached(`movie:${mid}:providers`, 12 * H, () => tmdb(`/movie/${mid}/watch/providers`, { language: null }));
  let title = localTitle(mid);
  if (!title) { try { title = (await getMovieRaw(mid)).value.title; } catch { title = null; } }
  return toProvidersES(value, title, fetchedAt);
}

export async function getExternalReviews(id) {
  assertTmdb();
  const mid = Number(id);
  const fetchLang = (lang) => cached(`movie:${mid}:reviews:${lang}`, 12 * H, () => tmdb(`/movie/${mid}/reviews`, { language: lang, page: 1 }));
  const [es, en] = await Promise.allSettled([fetchLang('es-ES'), fetchLang('en-US')]);
  if (es.status === 'rejected' && en.status === 'rejected') throw es.reason;
  const list = [];
  const seen = new Set();
  for (const [r, lang] of [[es, 'es'], [en, 'en']]) {
    if (r.status !== 'fulfilled') continue;
    for (const rv of r.value.value.results || []) { if (!seen.has(rv.id)) { seen.add(rv.id); list.push(toReview(rv, lang)); } }
  }
  return list.sort((a, b) => (b.language === 'es') - (a.language === 'es') || String(b.date).localeCompare(String(a.date)));
}

export async function getReviews(id) {
  const mid = Number(id);
  const community = listComments(mid);
  const cs = commentStats(mid);
  let external = [], tmdbAverage = null, tmdbVotes = null, externalError = null;
  if (cfgTmdb()) {
    try { external = await getExternalReviews(mid); } catch (err) { externalError = err.message; }
    try { const { value } = await getMovieRaw(mid); tmdbAverage = Math.round((value.vote_average || 0) * 10) / 10; tmdbVotes = value.vote_count || 0; }
    catch { const s = localSummary(mid); if (s) { tmdbAverage = s.rating; tmdbVotes = s.votes; } }
  } else externalError = 'TMDB no configurado: las reseñas externas no están disponibles.';
  const out = { external, community, stats: { tmdbAverage, tmdbVotes, ...cs } };
  if (externalError) out.externalError = externalError;
  return out;
}

export async function getPerson(id) {
  assertTmdb();
  const pid = Number(id);
  if (!Number.isInteger(pid) || pid <= 0) throw Object.assign(new Error('Identificador de persona no válido.'), { status: 400 });
  const { value: p } = await cached(`person:${pid}:detail`, 24 * H, () => tmdb(`/person/${pid}`, { append_to_response: 'movie_credits' }));
  let biography = p.biography || '';
  if (!biography) {
    try { biography = (await cached(`person:${pid}:bio:en`, 7 * 24 * H, () => tmdb(`/person/${pid}`, { language: 'en-US' }))).value.biography || ''; } catch { /* sin biografía */ }
  }
  const byPop = (a, b) => b.popularity - a.popularity;
  const directed = summaries((p.movie_credits?.crew || []).filter((c) => c.job === 'Director')).sort(byPop);
  const acted = summaries(p.movie_credits?.cast || []).sort(byPop);
  upsertMovies([...directed, ...acted]);
  return {
    id: p.id, name: p.name, biography, photo: img(p.profile_path, 'h632'), birthday: p.birthday || null, deathday: p.deathday || null,
    placeOfBirth: p.place_of_birth || null, department: p.known_for_department || null, directed, acted,
  };
}

export async function searchPeople(q, { limit = 8 } = {}) {
  assertTmdb();
  const query = String(q || '').trim();
  if (!query) return [];
  const { value } = await cached(`search:person:${normalize(query)}`, 24 * H, () => tmdb('/search/person', { query, include_adult: false }));
  return (value.results || []).sort((a, b) => (b.popularity || 0) - (a.popularity || 0)).slice(0, limit).map((p) => toPerson(p));
}

export async function listProvidersES() {
  if (!cfgTmdb()) return ES_PLATFORMS.map((p) => ({ id: p.id, name: p.name, logo: null, searchUrl: p.search }));
  const { value, fetchedAt } = await cached('providers:list:ES', 24 * H, () => tmdb('/watch/providers/movie', { watch_region: 'ES' }));
  const list = (value.results || [])
    .sort((a, b) => (a.display_priorities?.ES ?? a.display_priority ?? 999) - (b.display_priorities?.ES ?? b.display_priority ?? 999))
    .map((p) => ({ id: p.provider_id, name: p.provider_name, logo: img(p.logo_path, 'w92'), searchUrl: platformOf(p.provider_id)?.search || null }));
  kvSet('providers:logos', Object.fromEntries(list.map((p) => [p.id, p.logo])));
  return withMeta(list, { updatedAt: fetchedAt });
}

// ───────────────────────── Portada ─────────────────────────
export async function getHome() {
  if (!cfgTmdb()) {
    return { hero: [], featured: [], nowPlaying: [], upcoming: [], trending: [], hiddenGems: [], classics: [], spanish: [],
      updatedAt: { nowPlaying: null, upcoming: null, trending: null }, tmdbConfigured: false, reason: 'TMDB no está configurado (TMDB_API_KEY o TMDB_READ_TOKEN en server/.env).' };
  }
  const gemPage = 1 + Math.floor(Math.random() * 3);
  const jobs = {
    trending: getTrending(),
    featured: getPopularES(),
    nowPlaying: getNowPlayingES(),
    upcoming: getUpcomingES(),
    hiddenGems: discoverRaw({ include_adult: false, include_video: false, 'primary_release_date.gte': CATALOG_START_DATE, 'vote_average.gte': 7.3, 'vote_count.gte': 150, 'vote_count.lte': 1500, sort_by: 'vote_average.desc', page: gemPage }),
    classics: discoverRaw({ include_adult: false, include_video: false, 'primary_release_date.gte': CATALOG_START_DATE, 'primary_release_date.lte': '1989-12-31', 'vote_count.gte': 1500, sort_by: 'vote_average.desc', page: 1 }, 24 * H),
    spanish: discoverRaw({ include_adult: false, include_video: false, 'primary_release_date.gte': CATALOG_START_DATE, with_origin_country: 'ES', 'vote_count.gte': 30, sort_by: 'popularity.desc', page: 1 }),
  };
  const keys = Object.keys(jobs);
  const settled = await Promise.allSettled(Object.values(jobs));
  const out = {}; const errors = {};
  settled.forEach((s, i) => {
    const k = keys[i];
    if (s.status === 'fulfilled') out[k] = Array.isArray(s.value) ? s.value : s.value.results;
    else { out[k] = []; errors[k] = s.reason?.message; }
  });
  const meta = (i) => (settled[i].status === 'fulfilled' ? settled[i].value.updatedAt || null : null);
  out.hiddenGems = shuffle(out.hiddenGems);
  out.hero = out.trending.filter((m) => m.backdrop).slice(0, 6);
  out.updatedAt = { nowPlaying: meta(keys.indexOf('nowPlaying')), upcoming: meta(keys.indexOf('upcoming')), trending: meta(keys.indexOf('trending')) };
  out.tmdbConfigured = true;
  if (Object.keys(errors).length) out.errors = errors;
  if (Object.keys(errors).length === keys.length) { const e = settled[0].reason; throw e; }
  return out;
}

function shuffle(a, rnd = Math.random) { const arr = [...a]; for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }

// ───────────────────────── Categorías ─────────────────────────
const catPublic = (c) => ({ slug: c.slug, name: c.name, tagline: c.tagline, description: c.description, icon: c.icon, theme: c.theme, original: Boolean(c.original) });
let coversRefresh = null;
async function refreshCovers(missing) {
  const covers = kvGet('category:covers', {});
  for (const c of missing) {
    try {
      const r = await discoverMovies({ category: c.slug, page: 1 });
      const top = r.results.find((m) => m.backdrop);
      covers[c.slug] = { cover: top?.backdrop || null, movieId: top?.id || null, at: new Date().toISOString() };
      kvSet('category:covers', covers);
    } catch (err) { if (err.code === 'TMDB_NOT_CONFIGURED' || err.code === 'TMDB_AUTH') break; }
  }
}

export async function listCategories() {
  let covers = kvGet('category:covers', {});
  if (cfgTmdb()) {
    const missing = CATEGORIES.filter((c) => !covers[c.slug] || Date.now() - Date.parse(covers[c.slug].at) > 24 * H * 1000);
    if (missing.length) {
      coversRefresh ||= refreshCovers(missing).finally(() => { coversRefresh = null; });
      await Promise.race([coversRefresh, new Promise((r) => setTimeout(r, 3500).unref?.())]);
      covers = kvGet('category:covers', {});
    }
  }
  return CATEGORIES.map((c) => ({ ...catPublic(c), cover: covers[c.slug]?.cover || null }));
}

function relatedCategories(cat) {
  const g = new Set(String(cat.query.with_genres || '').split(/[|,]/).filter(Boolean));
  const kw = new Set(cat.query.keywords || []);
  const scored = CATEGORIES.filter((c) => c.slug !== cat.slug).map((c) => {
    let s = 0;
    for (const x of String(c.query.with_genres || '').split(/[|,]/)) if (g.has(x)) s += 2;
    for (const k of c.query.keywords || []) if (kw.has(k)) s += 1;
    if (c.theme?.effect === cat.theme?.effect) s += 0.5;
    return { c, s };
  }).sort((a, b) => b.s - a.s);
  return scored.slice(0, 6).map(({ c }) => ({ slug: c.slug, name: c.name, icon: c.icon }));
}

export async function getCategory(slug, { page = 1, sort } = {}) {
  const cat = CATEGORY_BY_SLUG[slug];
  if (!cat) throw Object.assign(new Error('Categoría no encontrada.'), { status: 404, code: 'NOT_FOUND' });
  assertTmdb();
  const r = await discoverMovies({ category: slug, page, sort });
  // Protagonistas frecuentes: repartos principales de las películas más populares de la categoría
  const counts = new Map();
  const top = [...r.results].sort((a, b) => b.popularity - a.popularity).slice(0, 8);
  await Promise.allSettled(top.map(async (m) => {
    const { value } = await cached(`movie:${m.id}:credits`, 7 * 24 * H, () => tmdb(`/movie/${m.id}/credits`, { language: null }));
    for (const c of (value.cast || []).slice(0, 4)) {
      const e = counts.get(c.id) || { person: toPerson(c), n: 0, titles: [] };
      e.n += 1; e.titles.push(m.title); delete e.person.character; counts.set(c.id, e);
    }
  }));
  const people = [...counts.values()].sort((a, b) => b.n - a.n || (b.person.photo ? 1 : 0) - (a.person.photo ? 1 : 0))
    .slice(0, 10).map((e) => ({ ...e.person, knownFor: e.titles }));
  return {
    category: { ...catPublic(cat), cover: kvGet('category:covers', {})[slug]?.cover || r.results.find((m) => m.backdrop)?.backdrop || null },
    page: r.page, totalPages: r.totalPages, totalResults: r.totalResults, results: r.results,
    people, gallery: r.results.map((m) => m.backdrop).filter(Boolean).slice(0, 12), related: relatedCategories(cat),
  };
}

// ───────────────────────── Recomendador ─────────────────────────
function seededRandom(seed) {
  if (seed === undefined || seed === null || seed === '') return Math.random;
  let h = 1779033703 ^ String(seed).length;
  for (const ch of String(seed)) { h = Math.imul(h ^ ch.charCodeAt(0), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export async function recommend(params = {}) {
  assertTmdb();
  const rnd = seededRandom(params.seed);
  const exclude = new Set(csv(params.exclude).map(Number));
  const decades = csv(params.decades).map(Number).filter((d) => d >= MIN_YEAR - 9 && d <= 2100);
  const base = { genres: csv(params.genres), genresMode: 'or', runtimeMax: params.runtimeMax, minRating: params.minRating,
    providers: params.providers, monetization: params.monetization, language: params.language, country: params.country,
    minVotes: num(params.minVotes) ?? 150, sort: 'popularity' };
  if (decades.length) base.decade = decades[Math.floor(rnd() * decades.length)];
  else if (params.yearFrom || params.yearTo) { base.yearFrom = params.yearFrom; base.yearTo = params.yearTo; }
  const first = await discoverMovies({ ...base, page: 1 });
  let pool = first.results;
  const maxPage = Math.min(first.totalPages || 1, 5);
  if (maxPage > 1) {
    const page = 1 + Math.floor(rnd() * maxPage);
    if (page > 1) { try { pool = (await discoverMovies({ ...base, page })).results; } catch { /* usa la página 1 */ } }
  }
  let results = pool.filter((m) => !exclude.has(m.id));
  if (!results.length) results = first.results.filter((m) => !exclude.has(m.id));
  const pick = results.length ? results[Math.floor(rnd() * results.length)] : null;
  let related = [];
  if (pick) {
    try {
      const { value } = await cached(`movie:${pick.id}:recs`, 24 * H, () => tmdb(`/movie/${pick.id}/recommendations`, { page: 1 }));
      related = summaries(value.results).filter((m) => m.id !== pick.id && !exclude.has(m.id)).slice(0, 12);
      upsertMovies(related);
    } catch { related = []; }
  }
  return { pick, results: results.filter((m) => m.id !== pick?.id).slice(0, 20), related, decade: base.decade || null };
}

// ───────────────────────── BUSCADOR TOLERANTE A ERRATAS ─────────────────────────
// Mapa español → palabras clave TMDB (inglés) para búsquedas descriptivas.
const ES_EN_KEYWORDS = [
  ['viaje en el tiempo', ['time travel']], ['viajes en el tiempo', ['time travel']], ['inteligencia artificial', ['artificial intelligence']],
  ['fin del mundo', ['end of the world']], ['agujero negro', ['black hole']], ['casa encantada', ['haunted house']],
  ['asesino en serie', ['serial killer']], ['realidad virtual', ['virtual reality']], ['segunda guerra mundial', ['world war ii']],
  ['primera guerra mundial', ['world war i']], ['guerra civil', ['civil war']], ['super heroe', ['superhero']], ['superheroe', ['superhero']],
  ['dentro de otros suenos', ['dream', 'subconscious']], ['suenos dentro', ['dream', 'subconscious']], ['suenos', ['dream']], ['sueno', ['dream']],
  ['espacio', ['space']], ['astronauta', ['astronaut']], ['astronautas', ['astronaut']], ['planeta', ['planet']], ['marte', ['mars']],
  ['dinosaurios', ['dinosaur']], ['dinosaurio', ['dinosaur']], ['tiburon', ['shark']], ['tiburones', ['shark']], ['robots', ['robot']], ['robot', ['robot']],
  ['zombis', ['zombie']], ['zombies', ['zombie']], ['zombi', ['zombie']], ['vampiros', ['vampire']], ['vampiro', ['vampire']],
  ['extraterrestres', ['alien']], ['alienigenas', ['alien']], ['aliens', ['alien']], ['fantasmas', ['ghost']], ['fantasma', ['ghost']],
  ['brujas', ['witch']], ['bruja', ['witch']], ['magos', ['wizard']], ['mago', ['wizard']], ['dragones', ['dragon']], ['dragon', ['dragon']],
  ['piratas', ['pirate']], ['pirata', ['pirate']], ['mafia', ['mafia']], ['atraco', ['heist']], ['robo', ['heist']], ['carcel', ['prison']], ['prision', ['prison']],
  ['hombres lobo', ['werewolf']], ['hombre lobo', ['werewolf']], ['boxeo', ['boxing']], ['futbol', ['football (soccer)']], ['naufragio', ['shipwreck']],
  ['isla desierta', ['deserted island']], ['submarino', ['submarine']], ['pandemia', ['pandemic']], ['virus', ['virus']], ['clones', ['clone']],
  ['memoria', ['memory']], ['amnesia', ['amnesia']], ['payaso', ['clown']], ['payasos', ['clown']], ['espias', ['spy']], ['espia', ['spy']],
  ['samurais', ['samurai']], ['samurai', ['samurai']], ['ninjas', ['ninja']], ['perro', ['dog']], ['perros', ['dog']], ['gato', ['cat']],
  ['caballos', ['horse']], ['tren', ['train']], ['avion', ['airplane']], ['titanic', ['titanic']], ['multiverso', ['multiverse']],
  ['bucle temporal', ['time loop']], ['mismo dia', ['time loop']], ['exorcismo', ['exorcism']], ['demonio', ['demon']], ['monstruo', ['monster']],
];
function semanticTerms(nq) {
  const padded = ` ${nq} `;
  const terms = [];
  let rest = padded;
  for (const [es, en] of ES_EN_KEYWORDS) {
    if (rest.includes(` ${es} `)) { terms.push(...en); rest = rest.replace(` ${es} `, ' '); }
  }
  return [...new Set(terms)].slice(0, 4);
}

// Vocabulario de títulos locales para corregir palabras (Levenshtein ≤ 2)
let vocab = null; let vocabAt = 0; let vocabCount = -1;
function getVocab() {
  const count = localCount();
  if (vocab && (count === vocabCount || (Date.now() - vocabAt < 15 * 60e3 && Math.abs(count - vocabCount) < vocabCount * 0.05))) return vocab;
  const byLen = new Map(); const freq = new Map();
  for (const r of db.prepare('SELECT title, original_title, alt_titles FROM movies ORDER BY popularity DESC LIMIT 300000').all()) {
    for (const w of normalize(`${r.title} ${r.original_title} ${r.alt_titles || ''}`).split(' ')) {
      if (w.length < 3 || /^\d+$/.test(w)) continue;
      freq.set(w, (freq.get(w) || 0) + 1);
    }
  }
  for (const [w, f] of freq) { if (!byLen.has(w.length)) byLen.set(w.length, []); byLen.get(w.length).push([w, f]); }
  vocab = { freq, byLen }; vocabAt = Date.now(); vocabCount = count;
  return vocab;
}
function correctWord(w, v) {
  if (w.length < 4 || STOPWORDS_ES.has(w) || v.freq.has(w) || /^\d+$/.test(w)) return w;
  const maxD = w.length <= 5 ? 1 : 2;
  let best = null; let bestD = maxD + 1; let bestF = 0;
  for (let len = w.length - maxD; len <= w.length + maxD; len++) {
    for (const [cand, f] of v.byLen.get(len) || []) {
      if (cand[0] !== w[0] && cand[1] !== w[1]) continue;
      const d = levenshtein(w, cand);
      if (d < bestD || (d === bestD && f > bestF)) { best = cand; bestD = d; bestF = f; }
    }
  }
  return best || w;
}
export function correctQuery(q) {
  const v = getVocab();
  if (!v.freq.size) return null;
  const words = normalize(q).split(' ');
  const out = words.map((w) => correctWord(w, v));
  const res = out.join(' ');
  return res !== words.join(' ') ? res : null;
}

// Variantes ortográficas/fonéticas habituales (y/ll, b/v, ai/ei, consonantes dobles...)
const PHONETIC = [[/y/g, 'll'], [/ll/g, 'y'], [/v/g, 'b'], [/b/g, 'v'], [/ai/g, 'ei'], [/ei/g, 'ai'], [/z/g, 's'], [/s(?=[ei])/g, 'c'],
  [/c(?=[ei])/g, 's'], [/k/g, 'c'], [/qu/g, 'k'], [/ph/g, 'f'], [/f/g, 'ph'], [/j/g, 'g'], [/g(?=[ei])/g, 'j'], [/i/g, 'y'], [/h/g, ''], [/w/g, 'u'], [/ks/g, 'x']];
export function wordVariants(word) {
  const out = new Set();
  for (const [re, rep] of PHONETIC) { const v = word.replace(re, rep); if (v !== word && v.length >= 3) out.add(v); }
  out.add(word.replace(/(.)\1+/g, '$1'));
  for (let i = 1; i < word.length; i++) {
    const c = word[i];
    if ('lnstmprcfgd'.includes(c) && word[i - 1] !== c && word[i + 1] !== c && /[aeiou]/.test(word[i - 1] || '')) out.add(word.slice(0, i) + c + word.slice(i));
  }
  out.delete(word);
  return [...out];
}
function prefixVariants(word) {
  const L = word.length;
  if (L < 6) return [];
  return [...new Set([L - 2, Math.ceil(L * 0.75), Math.ceil(L * 0.6), Math.ceil(L * 0.5)].filter((n) => n >= 4 && n < L).map((n) => word.slice(0, n)))];
}

function localTitleCandidates(q, limit = 300) {
  const ks = kwds(q);
  const words = (ks.length ? ks : normalize(q).split(' ')).filter((w) => w.length >= 2).slice(0, 8);
  if (!words.length) return [];
  const terms = words.map((w) => `"${w.slice(0, Math.max(2, Math.min(w.length, Math.ceil(w.length * 0.5) + 1)))}"*`);
  try {
    return db.prepare(`SELECT m.json, m.alt_titles FROM movies_fts f JOIN movies m ON m.id = f.rowid
      WHERE movies_fts MATCH ? ORDER BY bm25(movies_fts) LIMIT ?`).all(`{title original_title alt_titles} : (${terms.join(' OR ')})`, limit)
      .map((r) => ({ ...JSON.parse(r.json), _alts: r.alt_titles ? r.alt_titles.split(' | ') : [] }));
  } catch { return []; }
}
function localOverviewCandidates(q, limit = 20) {
  const stem = (w) => (w.length > 5 && w.endsWith('es') ? w.slice(0, -2) : w.length > 4 && w.endsWith('s') ? w.slice(0, -1) : w);
  const ks = kwds(q).map(stem).filter((w) => w.length >= 3).slice(0, 10);
  if (ks.length < 2) return [];
  try {
    return db.prepare(`SELECT m.json FROM movies_fts f JOIN movies m ON m.id = f.rowid WHERE movies_fts MATCH ?
      ORDER BY bm25(movies_fts, 2.0, 2.0, 1.0, 1.0) LIMIT ?`).all(`overview : (${ks.map((w) => `"${w}"*`).join(' OR ')})`, limit).map((r) => JSON.parse(r.json));
  } catch { return []; }
}

async function tmdbSearchMovies(query) {
  const nq = normalize(query);
  if (!nq) return [];
  const { value } = await cached(`search:movie:${nq}`, 24 * H, () => tmdb('/search/movie', { query, include_adult: false, page: 1 }));
  const res = summaries(value.results);
  upsertMovies(res);
  return res;
}

function titleScore(q, m) {
  let s = Math.max(fuzzyScore(q, m.title), fuzzyScore(q, m.originalTitle));
  for (const a of m._alts || []) s = Math.max(s, fuzzyScore(q, a) * 0.97);
  const nq = normalize(q);
  const ks = kwds(q);
  if (ks.length && ks.length <= 6) {
    const kq = ks.join(' ');
    s = Math.max(s, fuzzyScore(kq, kwds(m.title).join(' ')) * 0.95, fuzzyScore(kq, kwds(m.originalTitle).join(' ')) * 0.95);
  }
  if (nq && (normalize(m.title) === nq || normalize(m.originalTitle) === nq)) s = Math.max(s, 1);
  return s;
}

function matchCategories(q) {
  const nq = normalize(q); const kq = kwds(q).join(' ');
  if (!nq) return [];
  const out = [];
  for (const c of CATEGORIES) {
    const names = [normalize(c.name), ...(CATEGORY_SYNONYMS[c.slug] || []).map(normalize)];
    let best = 0;
    for (const n of names) {
      if (!n) continue;
      if (` ${nq} `.includes(` ${n} `)) { best = Math.max(best, n.length >= 4 ? 1 : 0.85); continue; }
      best = Math.max(best, fuzzyScore(nq, n) * (nq.split(' ').length > n.split(' ').length + 2 ? 0.8 : 1), kq ? fuzzyScore(kq, n) : 0);
    }
    if (best >= 0.8) out.push({ slug: c.slug, name: c.name, icon: c.icon, _s: best });
  }
  return out.sort((a, b) => b._s - a._s).slice(0, 5).map(({ _s, ...c }) => c);
}

const PLATFORM_ALIASES = { 8: ['netflix'], 119: ['amazon', 'prime', 'prime video', 'amazon prime'], 337: ['disney', 'disney+', 'disney plus'],
  1899: ['max', 'hbo', 'hbo max'], 2: ['apple tv', 'itunes'], 350: ['apple tv+', 'apple tv plus'], 149: ['movistar', 'movistar plus'],
  63: ['filmin'], 1773: ['skyshowtime', 'sky showtime'], 35: ['rakuten', 'rakuten tv'], 3: ['google play'], 541: ['rtve', 'rtve play'], 300: ['pluto', 'pluto tv'] };
function matchPlatforms(q) {
  const nq = normalize(q);
  if (!nq) return [];
  const logos = kvGet('providers:logos', {});
  const out = [];
  for (const p of ES_PLATFORMS) {
    const names = [normalize(p.name), ...(PLATFORM_ALIASES[p.id] || []).map(normalize)];
    let best = 0;
    for (const n of names) {
      if (` ${nq} `.includes(` ${n} `)) best = Math.max(best, n.length >= 4 ? 1 : 0.85);
      else best = Math.max(best, fuzzyScore(nq, n) * (n.length < 4 ? 0.9 : 1));
    }
    if (best >= 0.8) out.push({ id: p.id, name: p.name, logo: logos[p.id] || null, searchUrl: p.search, _s: best });
  }
  return out.sort((a, b) => b._s - a._s).slice(0, 4).map(({ _s, ...p }) => p);
}

async function searchCollections(q) {
  const { value } = await cached(`search:collection:${normalize(q)}`, 24 * H, () => tmdb('/search/collection', { query: q, include_adult: false }));
  return (value.results || []).slice(0, 5).map((c) => ({ id: c.id, name: c.name, poster: img(c.poster_path, 'w500') }));
}

async function searchCinemasSafe(q) {
  try {
    const mod = await import('./cinemas.js');
    if (typeof mod.searchCinemas !== 'function') return [];
    const r = await mod.searchCinemas({ q, limit: 5 });
    return Array.isArray(r) ? r.slice(0, 5) : Array.isArray(r?.results) ? r.results.slice(0, 5) : [];
  } catch { return []; }
}

const settle = async (p, fallback) => { try { return await p; } catch { return fallback; } };

/** Búsqueda global → { query, corrected, didYouMean, movies, people, categories, cinemas, platforms, collections } */
export async function searchAll(q, { limit = 12 } = {}) {
  const query = String(q || '').trim().slice(0, 200);
  const empty = { query, corrected: null, didYouMean: [], movies: [], people: [], categories: [], cinemas: [], platforms: [], collections: [], tmdbConfigured: cfgTmdb() };
  const nq = normalize(query);
  if (!nq) return empty;
  limit = Math.min(40, Math.max(1, Number(limit) || 12));
  const tmdbOn = cfgTmdb();
  const pool = new Map(); // id -> { m, title, sem, src }
  const add = (list, { sem = 0, bonusRank = 0 } = {}) => {
    list.forEach((m, i) => {
      if (!m || !m.id) return;
      const e = pool.get(m.id) || { m, title: titleScore(query, m), sem: 0, rank: 0 };
      if (m._alts && !e.m._alts) { e.m = m; e.title = titleScore(query, m); }
      if (sem) e.sem = Math.max(e.sem, sem * (1 - i / (list.length * 2 || 1)));
      if (bonusRank) e.rank = Math.max(e.rank, bonusRank * (1 - i / 20));
      pool.set(m.id, e);
    });
  };

  // 1) Índice local + 2) TMDB con la consulta original (en paralelo con personas, colecciones y cines)
  add(localTitleCandidates(query));
  const peopleP = tmdbOn ? settle(searchPeople(query, { limit: 8 }), []) : Promise.resolve([]);
  const collectionsP = tmdbOn ? settle(searchCollections(query), []) : Promise.resolve([]);
  const cinemasP = searchCinemasSafe(query);
  if (tmdbOn) add(await settle(tmdbSearchMovies(query), []), { bonusRank: 0.06 });

  const best = () => Math.max(0, ...[...pool.values()].map((e) => e.title));
  const strong = () => [...pool.values()].filter((e) => e.title >= 0.8).length;

  // 3) Corrección de erratas si los resultados son pocos o flojos
  let usedCorrection = false;
  if (best() < 0.86 || strong() < 1) {
    usedCorrection = true;
    const variants = [];
    const corrected = correctQuery(query);
    if (corrected) { variants.push(corrected); add(localTitleCandidates(corrected)); }
    const words = nq.split(' ').filter(Boolean);
    const ks = kwds(query);
    if (words.length === 1 || ks.length === 1) {
      const w = ks[0] || words[0];
      variants.push(...wordVariants(w).slice(0, 5), ...prefixVariants(w));
    } else {
      if (words.length > 2) variants.push(words.slice(0, -1).join(' '));
      if (words.length > 4) variants.push(words.slice(0, Math.ceil(words.length / 2)).join(' '));
      if (ks.length >= 2) variants.push(ks.join(' '), ks.slice(0, -1).join(' '));
      const longest = [...ks].sort((a, b) => b.length - a.length)[0];
      if (longest) {
        for (const v of wordVariants(longest).slice(0, 3)) variants.push(nq.replace(longest, v));
        variants.push(...prefixVariants(longest).slice(0, 2));
      }
    }
    const uniq = [...new Set(variants.map(normalize))].filter((v) => v && v !== nq && v.length >= 3).slice(0, 12);
    if (tmdbOn) {
      const res = await Promise.all(uniq.map((v) => settle(tmdbSearchMovies(v), [])));
      res.forEach((r) => add(r));
    }
    for (const v of uniq.slice(0, 4)) add(localTitleCandidates(v, 100));
  }

  // 4) Búsqueda semántica (descripciones): FTS de sinopsis locales + palabras clave TMDB
  let usedSemantic = false;
  const descriptive = kwds(query).length >= 3;
  if (descriptive && best() < 0.8) {
    usedSemantic = true;
    add(localOverviewCandidates(query), { sem: 0.62 });
    const terms = semanticTerms(nq);
    if (tmdbOn && terms.length) {
      try {
        const ids = await resolveKeywordIds(terms, { loose: true });
        if (ids.length) {
          const baseP = { include_adult: false, include_video: false, 'primary_release_date.gte': CATALOG_START_DATE, 'vote_count.gte': 500, sort_by: 'popularity.desc', page: 1 };
          if (ids.length > 1) add((await settle(discoverRaw({ ...baseP, with_keywords: ids.join(',') }), { results: [] })).results, { sem: 0.8 });
          add((await settle(discoverRaw({ ...baseP, with_keywords: ids.join('|') }), { results: [] })).results, { sem: 0.66 });
        }
      } catch { /* sin semántica */ }
    }
  }

  const ranked = [...pool.values()].map((e) => {
    const votesBoost = Math.min(0.06, 0.015 * Math.log10(1 + (e.m.votes || 0)));
    const score = Math.max(e.title, e.sem) + e.rank + 0.04 * Math.log10(1 + (e.m.popularity || 0)) + votesBoost;
    return { ...e, score };
  }).filter((e) => e.title >= 0.55 || e.sem > 0).sort((a, b) => b.score - a.score);

  const movies = ranked.slice(0, limit).map((e) => { const { _alts, ...m } = e.m; return m; });
  let correctedTitle = null;
  const top = ranked[0];
  if (top) {
    const qWords = kwds(query);
    const tWords = new Set([...normalize(top.m.title).split(' '), ...normalize(top.m.originalTitle).split(' ')]);
    const allIn = qWords.length > 0 && qWords.every((w) => tWords.has(w));
    if (!allIn && Math.max(top.title, top.sem) >= 0.6 && normalize(top.m.title) !== nq && normalize(top.m.originalTitle) !== nq) correctedTitle = top.m.title;
  }
  const didYouMean = (correctedTitle || usedSemantic)
    ? [...new Set(ranked.slice(correctedTitle ? 1 : 0).map((e) => e.m.title))].filter((t) => t !== correctedTitle).slice(0, 3) : [];

  const [people, collections, cinemas] = await Promise.all([peopleP, collectionsP, cinemasP]);
  return { ...empty, corrected: correctedTitle, didYouMean, movies, people, categories: matchCategories(query), cinemas, platforms: matchPlatforms(query), collections };
}
