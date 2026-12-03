// Cliente TMDB v3 + normalizadores a los tipos del contrato (docs/API.md).
import { config, isTmdbConfigured } from '../config.js';
import { fetchJson } from '../lib/http.js';
import { TMDB_GENRES, ES_PLATFORMS, CATALOG_START_DATE } from '../../../shared/categories.js';

const BASE = 'https://api.themoviedb.org/3';
const IMG = 'https://image.tmdb.org/t/p/';
export const MIN_YEAR = Number(CATALOG_START_DATE.slice(0, 4)) || 1970;

export const TMDB_NOT_CONFIGURED_MESSAGE = 'TMDB no está configurado: añade TMDB_API_KEY (clave v3) o TMDB_READ_TOKEN (token v4) en server/.env y reinicia el servidor. Puedes obtenerla gratis en https://www.themoviedb.org/settings/api';

export class TmdbNotConfiguredError extends Error {
  constructor() { super(TMDB_NOT_CONFIGURED_MESSAGE); this.code = 'TMDB_NOT_CONFIGURED'; this.status = 503; }
}

export function assertTmdb() { if (!isTmdbConfigured()) throw new TmdbNotConfiguredError(); }

/** Llamada a TMDB. `params.language` = null para omitir el idioma. */
export async function tmdb(path, params = {}, opts = {}) {
  assertTmdb();
  const url = new URL(BASE + path);
  const all = { language: config.tmdbLanguage, ...params };
  for (const [k, v] of Object.entries(all)) {
    if (v === undefined || v === null || v === '') continue;
    url.searchParams.set(k, Array.isArray(v) ? v.join(',') : String(v));
  }
  const headers = {};
  if (config.tmdbReadToken) headers.Authorization = `Bearer ${config.tmdbReadToken}`;
  else url.searchParams.set('api_key', config.tmdbApiKey);
  try {
    return await fetchJson(url.toString(), { headers, ...opts });
  } catch (err) {
    if (err.status === 401) { err.message = 'TMDB rechazó las credenciales (401). Revisa TMDB_API_KEY / TMDB_READ_TOKEN en server/.env.'; err.code = 'TMDB_AUTH'; }
    else if (err.status === 404) { err.message = 'No se encontró el recurso en TMDB.'; err.code = 'NOT_FOUND'; }
    else if (!err.code) { err.message = `Error al consultar TMDB: ${err.message}`; err.code = 'TMDB_ERROR'; }
    throw err;
  }
}

export const img = (p, size) => (p ? `${IMG}${size}${p}` : null);
const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
const uniqBy = (arr, key) => { const s = new Set(); return arr.filter((x) => { const k = typeof key === 'function' ? key(x) : x[key]; if (s.has(k)) return false; s.add(k); return true; }); };

export function toSummary(m) {
  if (!m || !m.id) return null;
  const date = m.release_date || null;
  const genreIds = m.genre_ids || (m.genres || []).map((g) => g.id);
  const genreName = (id) => TMDB_GENRES[id] || (m.genres || []).find((g) => g.id === id)?.name;
  return {
    id: m.id,
    title: m.title || m.original_title || '',
    originalTitle: m.original_title || m.title || '',
    year: date ? Number(date.slice(0, 4)) || null : null,
    releaseDate: date,
    poster: img(m.poster_path, 'w500'),
    posterSmall: img(m.poster_path, 'w185'),
    backdrop: img(m.backdrop_path, 'w1280'),
    rating: round1(m.vote_average),
    votes: m.vote_count || 0,
    genres: genreIds.map(genreName).filter(Boolean),
    genreIds,
    overview: m.overview || '',
    popularity: Number(m.popularity) || 0,
    originalLanguage: m.original_language || '',
  };
}

/** Filtra a estrenos desde 1970 (regla del catálogo). */
export const inCatalog = (s) => Boolean(s && s.year && s.year >= MIN_YEAR);
export const summaries = (list) => uniqBy((list || []).map(toSummary).filter(inCatalog), 'id');

export function toPerson(p, { photoSize = 'w185' } = {}) {
  if (!p) return null;
  const out = { id: p.id, name: p.name || p.original_name || '', photo: img(p.profile_path, photoSize) };
  if (p.character) out.character = p.character;
  if (p.job) out.job = p.job;
  const dep = p.known_for_department || p.department;
  if (dep) out.department = dep;
  if (Array.isArray(p.known_for)) out.knownFor = p.known_for.map((k) => k.title || k.name).filter(Boolean);
  return out;
}

export function platformOf(id) { return ES_PLATFORMS.find((x) => x.id === Number(id)) || null; }

export function toProvider(p, title) {
  const plat = platformOf(p.provider_id);
  return {
    id: p.provider_id, name: p.provider_name, logo: img(p.logo_path, 'w92'),
    searchUrl: plat ? plat.search + (title ? encodeURIComponent(title) : '') : null,
  };
}

const MONETIZATION = ['flatrate', 'rent', 'buy', 'free', 'ads'];
export function toProvidersES(wp, title, updatedAt) {
  const es = wp?.results?.ES || wp?.ES || null;
  const out = { region: 'ES', available: false, link: es?.link || null };
  for (const k of MONETIZATION) {
    out[k] = uniqBy([...(es?.[k] || [])].sort((a, b) => (a.display_priority ?? 99) - (b.display_priority ?? 99)), 'provider_id').map((p) => toProvider(p, title));
  }
  out.available = MONETIZATION.some((k) => out[k].length > 0);
  out.attribution = 'Datos de disponibilidad: JustWatch vía TMDB';
  out.updatedAt = updatedAt || new Date().toISOString();
  return out;
}

export function excerpt(text, max = 450) {
  const t = String(text || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  let cut = t.slice(0, max - 1);
  const sp = cut.lastIndexOf(' ');
  if (sp > max * 0.6) cut = cut.slice(0, sp);
  return cut.replace(/[\s.,;:!?¡¿\-–—]+$/u, '') + '…';
}

export function toReview(r, language) {
  const a = r.author_details || {};
  let avatar = a.avatar_path || null;
  if (avatar) avatar = /^\/https?:/.test(avatar) ? avatar.slice(1) : img(avatar, 'w185');
  return {
    id: r.id, author: r.author || a.name || a.username || 'Anónimo', username: a.username || null, avatar,
    rating: a.rating == null ? null : Number(a.rating), date: r.created_at || r.updated_at || null,
    excerpt: excerpt(r.content), url: r.url || `https://www.themoviedb.org/review/${r.id}`, source: 'TMDB', language,
  };
}

export function toVideo(v) {
  return {
    key: v.key, name: v.name, site: v.site, type: v.type, language: v.iso_639_1 || null, official: Boolean(v.official),
    url: `https://www.youtube.com/watch?v=${v.key}`, embedUrl: `https://www.youtube-nocookie.com/embed/${v.key}`,
  };
}

export function pickTrailer(videos) {
  const yt = (videos || []).filter((v) => v.site === 'YouTube' && v.key);
  const order = [
    (v) => v.type === 'Trailer' && v.iso_639_1 === 'es',
    (v) => v.type === 'Trailer' && v.iso_639_1 === 'en',
    (v) => v.type === 'Trailer',
    (v) => v.type === 'Teaser' && v.iso_639_1 === 'es',
    (v) => v.type === 'Teaser',
  ];
  for (const f of order) { const found = yt.filter(f).sort((a, b) => Number(b.official) - Number(a.official))[0]; if (found) return toVideo(found); }
  return null;
}

export function certificationES(releaseDates) {
  const es = (releaseDates?.results || []).find((r) => r.iso_3166_1 === 'ES');
  if (!es) return null;
  const sorted = [...(es.release_dates || [])].sort((a, b) => (a.type || 9) - (b.type || 9));
  return sorted.map((d) => (d.certification || '').trim()).find(Boolean) || null;
}

export function toDetail(m, { nowPlayingIds = new Set(), updatedAt } = {}) {
  const base = toSummary(m);
  const crew = m.credits?.crew || [];
  const directors = uniqBy(crew.filter((c) => c.job === 'Director'), 'id').map((c) => toPerson(c));
  const writers = uniqBy(crew.filter((c) => ['Screenplay', 'Writer', 'Story', 'Novel', 'Author', 'Original Story'].includes(c.job)), 'id').slice(0, 8).map((c) => toPerson(c));
  const cast = (m.credits?.cast || []).slice(0, 20).map((c) => toPerson(c));
  const vids = (m.videos?.results || []).filter((v) => v.site === 'YouTube' && v.key);
  const altTitles = uniqBy((m.alternative_titles?.titles || []).map((t) => t.title).filter(Boolean), (x) => x.toLowerCase())
    .filter((t) => t !== base.title && t !== base.originalTitle);
  return {
    ...base,
    runtime: m.runtime || null,
    tagline: m.tagline || '',
    status: m.status || null,
    countries: (m.production_countries || []).map((c) => c.name || c.iso_3166_1).filter(Boolean),
    spokenLanguages: (m.spoken_languages || []).map((l) => l.name || l.english_name || l.iso_639_1).filter(Boolean),
    productionCompanies: (m.production_companies || []).map((c) => ({ id: c.id, name: c.name, logo: img(c.logo_path, 'w92') })),
    directors, writers, cast,
    trailer: pickTrailer(m.videos?.results),
    videos: vids.slice(0, 12).map(toVideo),
    images: {
      backdrops: (m.images?.backdrops || []).slice(0, 16).map((i) => img(i.file_path, 'w1280')).filter(Boolean),
      posters: (m.images?.posters || []).slice(0, 12).map((i) => img(i.file_path, 'w500')).filter(Boolean),
    },
    certificationES: certificationES(m.release_dates),
    budget: m.budget || 0,
    revenue: m.revenue || 0,
    imdbId: m.imdb_id || null,
    homepage: m.homepage || null,
    collection: m.belongs_to_collection ? { id: m.belongs_to_collection.id, name: m.belongs_to_collection.name, poster: img(m.belongs_to_collection.poster_path, 'w500') } : null,
    keywords: (m.keywords?.keywords || []).map((k) => k.name),
    alternativeTitles: altTitles.slice(0, 20),
    providers: toProvidersES(m['watch/providers'], base.title, updatedAt),
    similar: summaries(m.similar?.results).slice(0, 20),
    recommendations: summaries(m.recommendations?.results).slice(0, 20),
    inCinemasES: nowPlayingIds.has(m.id),
    source: 'TMDB',
    updatedAt: updatedAt || new Date().toISOString(),
  };
}
