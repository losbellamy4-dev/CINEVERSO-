// Sesiones de cine (horarios) a través de proveedores AUTORIZADOS. Nunca se inventan sesiones:
// si no hay proveedor configurado o falla, se devuelve verified:false con el motivo y la web oficial del cine.
import { cached } from '../db.js';
import { config, isTmdbConfigured } from '../config.js';
import { fetchJson } from '../lib/http.js';
import { fuzzyScore, similarity } from '../lib/text.js';
import { haversineKm } from './cinemas.js';

const TTL = 20 * 60; // 20 minutos

const movieGluConfigured = () => Boolean(config.movieglu.client && config.movieglu.apiKey && config.movieglu.authorization);
const isapiConfigured = () => Boolean(config.isapiKey);

export function listProviders() {
  return [
    { name: 'MovieGlu', configured: movieGluConfigured() },
    { name: 'International Showtimes', configured: isapiConfigured() },
  ];
}

const tzFor = (cinema) => (cinema && Number(cinema.lon) < -12 ? 'Atlantic/Canary' : 'Europe/Madrid');
export function todayIn(tz = 'Europe/Madrid', offsetDays = 0) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date(Date.now() + offsetDays * 86400000));
}
function tzOffset(dateStr, tz) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  const part = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(d).find((p) => p.type === 'timeZoneName')?.value || 'GMT';
  const m = /GMT([+-]\d{2}):?(\d{2})?/.exec(part);
  return m ? `${m[1]}:${m[2] || '00'}` : '+00:00';
}
const localIso = (dateStr, hhmm, tz) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || ''));
  if (!m) return null;
  return `${dateStr}T${m[1].padStart(2, '0')}:${m[2]}:00${tzOffset(dateStr, tz)}`;
};

// ── MovieGlu ──
async function mgFetch(endpoint, cinema) {
  const mg = config.movieglu;
  const res = await fetchJson(`${mg.baseUrl.replace(/\/$/, '')}/${endpoint}`, {
    raw: true, timeoutMs: 15000, retries: 1,
    headers: {
      client: mg.client, 'x-api-key': mg.apiKey, authorization: mg.authorization, territory: mg.territory,
      'api-version': 'v201', 'device-datetime': new Date().toISOString(), geolocation: `${cinema.lat};${cinema.lon}`,
    },
  });
  if (res.status === 204) return null; // sin resultados
  return res.json();
}

async function movieGlu(cinema, date) {
  const nearby = await mgFetch('cinemasNearby/?n=5', cinema);
  const candidates = (nearby?.cinemas || []).map((c) => {
    const dist = Number.isFinite(Number(c.lat)) && Number.isFinite(Number(c.lng)) ? haversineKm(cinema.lat, cinema.lon, Number(c.lat), Number(c.lng)) * 1000 : Infinity;
    return { c, dist, sim: Math.max(fuzzyScore(cinema.name, c.cinema_name || ''), similarity(cinema.name, c.cinema_name || '')) };
  }).filter((x) => x.dist <= 400 && (x.sim >= 0.5 || x.dist <= 80)).sort((a, b) => b.sim - a.sim || a.dist - b.dist);
  const match = candidates[0]?.c;
  if (!match) return { notFound: true };
  const data = await mgFetch(`cinemaShowTimes/?cinema_id=${encodeURIComponent(match.cinema_id)}&date=${date}`, cinema);
  const tz = tzFor(cinema);
  const films = (data?.films || []).map((f) => {
    const posterObj = f.images?.poster && Object.values(f.images.poster)[0];
    const sessions = [];
    for (const [format, showing] of Object.entries(f.showings || {})) {
      for (const t of showing?.times || []) {
        const start = localIso(date, t.start_time, tz);
        if (start) sessions.push({ start, language: f.version_type || null, format: format === 'Standard' ? null : format, bookingUrl: t.booking_link || f.booking_link || null });
      }
    }
    sessions.sort((a, b) => a.start.localeCompare(b.start));
    return {
      title: f.film_name, tmdbId: null, poster: posterObj?.medium?.film_image || null, overview: null,
      runtime: Number(f.duration_mins) || null, ageRating: f.age_rating?.[0]?.rating || null, sessions,
    };
  }).filter((f) => f.title && f.sessions.length);
  return { films, providerCinema: { id: match.cinema_id, name: match.cinema_name } };
}

// ── International Showtimes API v4 ──
async function isapi(cinema, date) {
  const base = 'https://api.internationalshowtimes.com/v4';
  const headers = { 'X-API-Key': config.isapiKey };
  const near = await fetchJson(`${base}/cinemas?location=${cinema.lat},${cinema.lon}&distance=1`, { headers, timeoutMs: 15000, retries: 1 });
  const candidates = (near?.cinemas || []).map((c) => {
    const lat = Number(c.location?.lat), lon = Number(c.location?.lon);
    const dist = Number.isFinite(lat) && Number.isFinite(lon) ? haversineKm(cinema.lat, cinema.lon, lat, lon) * 1000 : Infinity;
    return { c, dist, sim: Math.max(fuzzyScore(cinema.name, c.name || ''), similarity(cinema.name, c.name || '')) };
  }).filter((x) => x.dist <= 400 && (x.sim >= 0.5 || x.dist <= 80)).sort((a, b) => b.sim - a.sim || a.dist - b.dist);
  const match = candidates[0]?.c;
  if (!match) return { notFound: true };
  const tz = tzFor(cinema), off = tzOffset(date, tz);
  const q = new URLSearchParams({ cinema_id: match.id, time_from: `${date}T00:00:00${off}`, time_to: `${date}T23:59:59${off}` });
  const st = await fetchJson(`${base}/showtimes?${q}`, { headers, timeoutMs: 15000, retries: 1 });
  const showtimes = st?.showtimes || [];
  const ids = [...new Set(showtimes.map((s) => s.movie_id).filter(Boolean))];
  const movies = new Map();
  if (ids.length) {
    const mv = await fetchJson(`${base}/movies?ids=${ids.join(',')}`, { headers, timeoutMs: 15000, retries: 1 });
    for (const m of mv?.movies || []) movies.set(String(m.id), m);
  }
  const byMovie = new Map();
  for (const s of showtimes) {
    const m = movies.get(String(s.movie_id));
    const key = String(s.movie_id);
    if (!byMovie.has(key)) {
      byMovie.set(key, {
        title: m?.title || m?.original_title || null, tmdbId: m?.tmdb_id ? Number(m.tmdb_id) : null,
        poster: m?.poster_image_thumbnail || m?.poster_image || null, overview: m?.synopsis || null,
        runtime: Number(m?.runtime) || null, ageRating: m?.age_limits?.ES ?? null, sessions: [],
      });
    }
    const format = [s.is_3d ? '3D' : null, s.is_imax ? 'IMAX' : null].filter(Boolean).join(' ') || null;
    byMovie.get(key).sessions.push({ start: s.start_at, language: s.language || null, format, bookingUrl: s.booking_link || null });
  }
  const films = [...byMovie.values()].filter((f) => f.title && f.sessions.length)
    .map((f) => ({ ...f, sessions: f.sessions.sort((a, b) => String(a.start).localeCompare(String(b.start))) }));
  return { films, providerCinema: { id: match.id, name: match.name } };
}

// Asocia títulos a TMDB (opcional) para enlazar con la ficha de la película.
async function attachTmdb(films) {
  if (!isTmdbConfigured()) return films;
  let movies;
  try { movies = await import('./movies.js'); } catch { return films; }
  if (typeof movies.searchAll !== 'function') return films;
  for (const f of films.slice(0, 25)) {
    if (f.tmdbId) continue;
    try {
      const r = await movies.searchAll(f.title, { limit: 5 });
      const list = Array.isArray(r) ? r : r?.movies || r?.results || [];
      let best = null, bestS = 0;
      for (const m of list) {
        const s = Math.max(fuzzyScore(f.title, m.title || ''), fuzzyScore(f.title, m.originalTitle || ''));
        if (s > bestS) { bestS = s; best = m; }
      }
      if (best && bestS >= 0.85) {
        f.tmdbId = best.id;
        f.poster = f.poster || best.poster || null;
        f.overview = f.overview || best.overview || null;
      }
    } catch { /* la asociación con TMDB es opcional */ }
  }
  return films;
}

const NO_PROVIDER_REASON = 'Horarios no verificados: no hay ningún proveedor autorizado de sesiones configurado (MOVIEGLU_* o ISAPI_KEY). Consulta la web oficial del cine.';

/** getShowtimes(cinema: Cinema, date?: 'YYYY-MM-DD') → ShowtimesResult */
export async function getShowtimes(cinema, date) {
  const tz = tzFor(cinema);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) ? String(date) : todayIn(tz);
  const officialUrl = cinema?.website || null;
  const base = { verified: false, provider: null, updatedAt: null, date: day, officialUrl, films: [] };
  if (!cinema) return { ...base, reason: 'Cine no encontrado.' };

  const adapters = [];
  if (movieGluConfigured()) adapters.push(['MovieGlu', movieGlu]);
  if (isapiConfigured()) adapters.push(['International Showtimes', isapi]);
  if (!adapters.length) return { ...base, reason: NO_PROVIDER_REASON };

  const reasons = [];
  for (const [name, fn] of adapters) {
    try {
      const r = await cached(`showtimes:${name}:${cinema.id}:${day}`, TTL, async () => {
        const res = await fn(cinema, day);
        if (res.notFound) return res;
        return { ...res, films: await attachTmdb(res.films) };
      });
      const v = r.value;
      if (v.notFound) { reasons.push(`${name} no tiene este cine en su catálogo.`); continue; }
      const out = { ...base, verified: true, provider: name, updatedAt: r.fetchedAt, films: v.films };
      if (r.stale) { out.stale = true; out.reason = `Datos de ${name} de ${r.fetchedAt}: no se pudo actualizar (${r.error}).`; }
      if (!v.films.length) out.reason = `${name} no tiene sesiones publicadas para este cine el ${day}.`;
      return out;
    } catch (err) {
      reasons.push(`No se pudieron obtener las sesiones de ${name} (${err.message}).`);
    }
  }
  return { ...base, provider: adapters[0][0], reason: `Horarios no verificados: ${reasons.join(' ')} Consulta la web oficial del cine.` };
}
