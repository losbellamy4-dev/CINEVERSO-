// CineVerso AI: intención → herramientas con datos REALES (TMDB/JustWatch, cines OSM/Wikidata, sesiones autorizadas)
// → respuesta. Si Ollama está disponible, redacta con el LLM SOLO a partir de esos datos; si no, plantillas deterministas.
import { parseIntent, intentFromLlm, COMMON_ES_PROVIDERS } from './intent.js';
import { searchCinemas, findPlace } from './cinemas.js';
import { getShowtimes, todayIn } from './showtimes.js';
import * as ollama from './ollama.js';
import { fuzzyScore } from '../lib/text.js';
import { CATEGORY_BY_SLUG } from '../../../shared/categories.js';

const movies = () => import('./movies.js');
const NO_LLM_NOTICE = 'Ollama no está disponible: respuesta generada por el motor de búsqueda de CineVerso sin IA generativa.';
const SITE_MAP = 'Rutas: / (inicio), /peliculas (catálogo con filtros), /pelicula/:id (ficha), /categorias, /categoria/:slug, /cines (mapa de cines de España), /donde-ver (plataformas), /recomendador, /favoritos, /ai, /persona/:id, /estado.';

// ── Intención con LLM opcional (solo si las reglas dudan) ──
export async function parseIntentSmart(text, context = {}, { model, signal } = {}) {
  const rules = parseIntent(text, context);
  if (rules.confidence >= 0.6) return rules;
  const st = await ollama.getStatus();
  if (!st.available && !st.lmstudio?.available) return rules;
  const obj = await ollama.chatJson({
    model, signal,
    messages: [
      { role: 'system', content: 'Clasifica la petición de un usuario de una web de cine en España. Responde SOLO con JSON: {"type": uno de [search_movie, where_to_watch, free_legal, cast, director_filmography, person_filmography, discover, cinemas_city, movie_in_cinema_city, release_date, recommend, navigate, smalltalk], "title": string|null, "person": string|null, "city": string|null, "genres": number[] (ids de género TMDB), "yearFrom": number|null, "yearTo": number|null, "runtimeMax": number|null, "providers": number[] (ids TMDB: Netflix 8, Prime Video 119, Disney+ 337, Max 1899, Apple TV+ 350, Movistar+ 149, Filmin 63, SkyShowtime 1773, Rakuten 35)}. No inventes: usa null si no aparece.' },
      { role: 'user', content: String(text).slice(0, 500) },
    ],
  });
  return intentFromLlm(obj, rules) || rules;
}

// ── Utilidades de datos ──
const short = (s, n = 200) => (s && s.length > n ? `${s.slice(0, n - 1)}…` : s || '');
const provNames = (list) => (list || []).map((p) => p.name);

async function findMovie({ title, movieId }) {
  const m = await movies();
  if (movieId) return m.getMovieDetail(movieId);
  if (!title) return null;
  const r = await m.searchAll(title, { limit: 6 });
  if (r && r.tmdbConfigured === false) {
    const { TMDB_NOT_CONFIGURED_MESSAGE } = await import('./tmdb.js');
    throw Object.assign(new Error(TMDB_NOT_CONFIGURED_MESSAGE), { code: 'TMDB_NOT_CONFIGURED' });
  }
  const list = r?.movies || [];
  if (!list.length) return null;
  let best = list[0], bestS = -1;
  for (const mv of list) {
    const s = Math.max(fuzzyScore(title, mv.title || ''), fuzzyScore(title, mv.originalTitle || '')) + Math.min(0.05, (mv.popularity || 0) / 20000);
    if (s > bestS) { bestS = s; best = mv; }
  }
  return best;
}

async function withProviders(list, n = 6) {
  const m = await movies();
  return Promise.all(list.map(async (mv, i) => {
    if (i >= n) return mv;
    try { return { ...mv, providers: await m.getProviders(mv.id) }; } catch { return mv; }
  }));
}

async function findPerson(name, prefer) {
  const m = await movies();
  const people = await m.searchPeople(name, { limit: 5 });
  if (!people.length) return null;
  let best = people[0], bestS = -1;
  for (const p of people) {
    const s = fuzzyScore(name, p.name) + (prefer && p.department === prefer ? 0.1 : 0);
    if (s > bestS) { bestS = s; best = p; }
  }
  return m.getPerson(best.id);
}

function cinemasUrl(city, lat, lon) {
  const qs = new URLSearchParams();
  if (city) qs.set('city', city);
  if (Number.isFinite(lat) && Number.isFinite(lon)) { qs.set('lat', lat.toFixed(4)); qs.set('lon', lon.toFixed(4)); }
  return `/cines?${qs}`;
}

async function cinemasIn(city, limit = 12) {
  let r = searchCinemas({ city, limit });
  let center = null;
  const place = findPlace(city);
  if (place) center = { lat: place.lat, lon: place.lon };
  if (!r.total) {
    try {
      const { geocode } = await import('../routes/geocode.js');
      const g = await geocode(city);
      if (g) { center = { lat: g.lat, lon: g.lon }; r = searchCinemas({ lat: g.lat, lon: g.lon, radius: 20, limit }); }
    } catch { /* geocodificación opcional */ }
  }
  if (!center && r.results[0]) center = { lat: r.results[0].lat, lon: r.results[0].lon };
  return { ...r, center };
}

const WHEN_LABEL = { today: 'hoy', tonight: 'esta noche', afternoon: 'esta tarde', tomorrow: 'mañana' };
function sessionFits(startIso, when) {
  const d = new Date(startIso);
  if (Number.isNaN(d.getTime())) return false;
  const hour = Number(new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', hour12: false }).format(d));
  if (when === 'afternoon') return hour >= 15 && hour < 21;
  if (when === 'tonight') return hour >= 20 || hour < 3;
  if (when === 'today') return d.getTime() >= Date.now() - 15 * 60000;
  return true;
}

// ── Ejecución de herramientas según la intención ──
export async function executeIntent(intent, context = {}) {
  const p = intent.params || {};
  const res = { movies: [], cinemas: [], people: [], showtimes: [], actions: [], facts: {} };
  const m = () => movies();
  switch (intent.type) {
    case 'navigate':
      res.actions.push({ type: 'navigate', to: p.to, label: p.label || 'Abrir' });
      break;
    case 'where_to_watch':
    case 'free_legal': {
      const mv = await findMovie(p);
      if (!mv) { res.facts.notFound = p.title; break; }
      const prov = await (await m()).getProviders(mv.id);
      res.movies = [{ ...mv, providers: prov }];
      res.providers = prov;
      res.facts.movie = mv;
      res.actions.push({ type: 'navigate', to: `/pelicula/${mv.id}`, label: `Ver ficha de ${mv.title}` });
      break;
    }
    case 'cast': {
      const mv = await findMovie(p);
      if (!mv) { res.facts.notFound = p.title; break; }
      const detail = mv.cast ? mv : await (await m()).getMovieDetail(mv.id);
      res.movies = [detail];
      res.people = p.role === 'director' ? detail.directors || [] : (detail.cast || []).slice(0, 12);
      res.facts.movie = detail;
      res.facts.directors = detail.directors || [];
      res.actions.push({ type: 'navigate', to: `/pelicula/${detail.id}`, label: `Ver ficha de ${detail.title}` });
      break;
    }
    case 'director_filmography':
    case 'person_filmography': {
      const person = p.person ? await findPerson(p.person, intent.type === 'director_filmography' ? 'Directing' : null) : null;
      if (!person) { res.facts.notFound = p.person; break; }
      const directing = intent.type === 'director_filmography' || (person.department === 'Directing' && person.directed.length >= person.acted.length);
      res.movies = (directing ? person.directed : person.acted).slice(0, 8);
      res.people = [{ id: person.id, name: person.name, photo: person.photo, department: person.department }];
      res.facts.person = person; res.facts.directing = directing;
      res.facts.total = (directing ? person.directed : person.acted).length;
      res.actions.push({ type: 'navigate', to: `/persona/${person.id}`, label: `Ver ficha de ${person.name}` });
      break;
    }
    case 'discover':
    case 'recommend': {
      const mod = await m();
      const providers = p.providers?.length ? p.providers : (p.onlyAvailableES ? COMMON_ES_PROVIDERS : undefined);
      let list;
      if (intent.type === 'recommend') {
        const r = await mod.recommend({ genres: p.genres?.join(','), decades: p.decade ? String(p.decade) : undefined, yearFrom: p.yearFrom, yearTo: p.yearTo,
          runtimeMax: p.runtimeMax, minRating: p.minRating, providers: providers?.join(','), country: p.country });
        list = [r.pick, ...(r.results || [])].filter(Boolean);
        res.facts.pick = r.pick || null;
      } else {
        const r = await mod.discoverMovies({
          genres: p.genres, category: p.genres?.length ? undefined : p.category, yearFrom: p.yearFrom, yearTo: p.yearTo,
          runtimeMin: p.runtimeMin, runtimeMax: p.runtimeMax, minRating: p.minRating, minVotes: p.minVotes ?? (p.minRating ? 200 : undefined),
          providers, monetization: p.monetization?.join?.(',') || p.monetization, country: p.country,
          sort: p.sort || (p.minRating ? 'rating' : 'popularity'), page: 1,
        });
        list = r.results || [];
        res.facts.totalResults = r.totalResults ?? list.length;
      }
      const seen = new Set();
      list = list.filter((x) => x && !seen.has(x.id) && seen.add(x.id)).slice(0, 8);
      res.movies = providers || p.monetization ? await withProviders(list, 6) : list;
      res.facts.filters = { ...p, providers };
      if (p.navigateTo) res.actions.push({ type: 'navigate', to: p.navigateTo, label: p.category && CATEGORY_BY_SLUG[p.category] ? `Ver ${CATEGORY_BY_SLUG[p.category].name}` : 'Ver resultados con estos filtros' });
      else if (intent.type === 'recommend') res.actions.push({ type: 'navigate', to: '/recomendador', label: 'Abrir el recomendador' });
      break;
    }
    case 'cinemas_city': {
      if (!p.city) { res.actions.push({ type: 'navigate', to: '/cines', label: 'Abrir el mapa de cines' }); res.facts.noCity = true; break; }
      const r = await cinemasIn(p.city, 12);
      res.cinemas = r.results; res.facts.total = r.total; res.facts.city = p.city;
      res.actions.push({ type: 'navigate', to: cinemasUrl(p.city, r.center?.lat, r.center?.lon), label: `Ver cines de ${p.city} en el mapa` });
      break;
    }
    case 'movie_in_cinema_city': {
      let mv = null;
      try { mv = await findMovie(p); } catch (err) { if (err.code !== 'TMDB_NOT_CONFIGURED') throw err; res.facts.tmdbMissing = err.message; }
      if (mv) { res.movies = [mv]; res.facts.movie = mv; }
      if (mv && !('inCinemasES' in mv)) {
        try { const now = await (await m()).getNowPlayingES(); const list = now?.results || now || []; res.facts.inCinemasES = Array.isArray(list) ? list.some((x) => x.id === mv.id) : null; } catch { /* opcional */ }
      } else if (mv) res.facts.inCinemasES = mv.inCinemasES;
      if (!p.city) { res.facts.noCity = true; break; }
      const r = await cinemasIn(p.city, 6);
      res.cinemas = r.results; res.facts.city = p.city; res.facts.total = r.total;
      const date = todayIn('Europe/Madrid', p.when === 'tomorrow' ? 1 : 0);
      const title = mv?.title || p.title;
      const results = await Promise.all(r.results.slice(0, 6).map(async (c) => {
        const st = await getShowtimes(c, date);
        const films = st.verified ? st.films.filter((f) => (mv && f.tmdbId === mv.id) || fuzzyScore(title || '', f.title) >= 0.8 || (mv?.originalTitle && fuzzyScore(mv.originalTitle, f.title) >= 0.85)) : [];
        const sessions = films.flatMap((f) => f.sessions.map((s) => ({ ...s, film: f.title }))).filter((s) => sessionFits(s.start, p.when));
        return { cinema: { id: c.id, name: c.name, address: c.address, city: c.city, website: c.website }, verified: st.verified, provider: st.provider, reason: st.reason || null, officialUrl: st.officialUrl, date, sessions };
      }));
      res.showtimes = results;
      res.facts.anyVerified = results.some((x) => x.verified);
      res.actions.push({ type: 'navigate', to: cinemasUrl(p.city, r.center?.lat, r.center?.lon), label: `Ver cines de ${p.city}` });
      if (mv) res.actions.push({ type: 'navigate', to: `/pelicula/${mv.id}`, label: `Ver ficha de ${mv.title}` });
      break;
    }
    case 'release_date': {
      const mv = await findMovie(p);
      if (!mv) { res.facts.notFound = p.title; break; }
      const mod = await m();
      const detail = mv.status !== undefined ? mv : await mod.getMovieDetail(mv.id);
      res.movies = [detail]; res.facts.movie = detail;
      try { const up = await mod.getUpcomingES(); const list = up?.results || up || []; res.facts.upcomingES = Array.isArray(list) ? list.find((x) => x.id === detail.id) || null : null; } catch { /* opcional */ }
      res.actions.push({ type: 'navigate', to: `/pelicula/${detail.id}`, label: `Ver ficha de ${detail.title}` });
      break;
    }
    case 'search_movie': {
      if (!p.title && !p.movieId) break;
      if (p.movieId) { res.movies = [await (await m()).getMovieDetail(p.movieId)]; break; }
      const r = await (await m()).searchAll(p.title, { limit: 8 });
      if (r?.tmdbConfigured === false && !(r.movies || []).length) {
        const { TMDB_NOT_CONFIGURED_MESSAGE } = await import('./tmdb.js');
        throw Object.assign(new Error(TMDB_NOT_CONFIGURED_MESSAGE), { code: 'TMDB_NOT_CONFIGURED' });
      }
      res.movies = (r?.movies || []).slice(0, 8); res.people = (r?.people || []).slice(0, 4); res.cinemas = (r?.cinemas || []).slice(0, 4);
      res.facts.corrected = r?.corrected || null;
      if (res.movies[0]) res.actions.push({ type: 'navigate', to: `/pelicula/${res.movies[0].id}`, label: `Ver ficha de ${res.movies[0].title}` });
      break;
    }
    default: break;
  }
  return res;
}

// ── Respuesta determinista (sin LLM) ──
const yr = (mv) => (mv?.year ? ` (${mv.year})` : '');
const listTitles = (arr, n = 6) => arr.slice(0, n).map((mv) => `«${mv.title}»${yr(mv)}${mv.rating ? ` — ${mv.rating.toFixed ? mv.rating.toFixed(1) : mv.rating}/10` : ''}`).join('; ');
function describeProviders(prov) {
  if (!prov || !prov.available) return null;
  const parts = [['Suscripción', prov.flatrate], ['Gratis', prov.free], ['Con anuncios', prov.ads], ['Alquiler', prov.rent], ['Compra', prov.buy]]
    .filter(([, l]) => l?.length).map(([k, l]) => `${k}: ${provNames(l).join(', ')}`);
  return parts.length ? parts.join('. ') : null;
}
function filtersText(f = {}) {
  const parts = [];
  if (f.category && CATEGORY_BY_SLUG[f.category]) parts.push(`de ${CATEGORY_BY_SLUG[f.category].name.toLowerCase()}`);
  if (f.decade) parts.push(`de los años ${String(f.decade).slice(2)}`);
  else if (f.yearFrom && f.yearTo && f.yearFrom === f.yearTo) parts.push(`de ${f.yearFrom}`);
  else if (f.yearFrom || f.yearTo) parts.push(`entre ${f.yearFrom || '1970'} y ${f.yearTo || 'hoy'}`);
  if (f.runtimeMax) parts.push(`de menos de ${f.runtimeMax} minutos`);
  if (f.minRating) parts.push(`con nota de al menos ${f.minRating}`);
  if (f.providerNames?.length) parts.push(`en ${f.providerNames.join(', ')}`);
  else if (f.onlyAvailableES) parts.push('disponibles en plataformas en España');
  return parts.join(' ');
}

export function composeAnswer(intent, r) {
  const p = intent.params || {};
  const f = r.facts || {};
  if (f.notFound !== undefined) return `No he encontrado resultados para «${f.notFound || 'tu búsqueda'}» en TMDB. Prueba con el título original o revisa la ortografía.`;
  switch (intent.type) {
    case 'navigate': return `Te llevo a ${p.label || p.to}.`;
    case 'where_to_watch': {
      const mv = f.movie, d = describeProviders(r.providers);
      if (!d) return `Ahora mismo «${mv.title}»${yr(mv)} no aparece disponible en ninguna plataforma en España según JustWatch (vía TMDB).${r.providers?.link ? ` Más información: ${r.providers.link}` : ''}`;
      return `«${mv.title}»${yr(mv)} está disponible en España en: ${d}. (Datos de disponibilidad: JustWatch vía TMDB.)`;
    }
    case 'free_legal': {
      const mv = f.movie, prov = r.providers || {};
      const free = [...(prov.free || []), ...(prov.ads || [])];
      if (free.length) return `Puedes ver «${mv.title}»${yr(mv)} gratis y de forma legal en: ${provNames(free).join(', ')}. (Datos: JustWatch vía TMDB.)`;
      const d = describeProviders(prov);
      return `No he encontrado ninguna opción gratuita y legal para «${mv.title}»${yr(mv)} en España.${d ? ` Opciones disponibles: ${d}.` : ''}`;
    }
    case 'cast': {
      const mv = f.movie;
      if (p.role === 'director') return f.directors?.length ? `«${mv.title}»${yr(mv)} está dirigida por ${f.directors.map((x) => x.name).join(', ')}.` : `TMDB no indica el director de «${mv.title}».`;
      if (!r.people.length) return `TMDB no tiene información de reparto para «${mv.title}».`;
      return `Reparto principal de «${mv.title}»${yr(mv)}: ${r.people.slice(0, 8).map((x) => (x.character ? `${x.name} (${x.character})` : x.name)).join(', ')}.${f.directors?.length ? ` Dirección: ${f.directors.map((x) => x.name).join(', ')}.` : ''}`;
    }
    case 'director_filmography':
    case 'person_filmography': {
      const who = f.person?.name;
      if (!r.movies.length) return `No he encontrado películas (desde 1970) de ${who} en TMDB.`;
      return `${f.directing ? `Películas dirigidas por ${who}` : `Películas con ${who}`} (${f.total} en total desde 1970; las más populares): ${listTitles(r.movies, 8)}.`;
    }
    case 'discover':
    case 'recommend': {
      if (!r.movies.length) return `No he encontrado películas ${filtersText(f.filters)}. Prueba a relajar algún filtro.`;
      const intro = intent.type === 'recommend'
        ? (f.pick ? `Te recomiendo «${f.pick.title}»${yr(f.pick)}${f.pick.rating ? ` (${f.pick.rating}/10)` : ''}. Otras opciones: ` : 'Algunas recomendaciones: ')
        : `He encontrado ${f.totalResults > r.movies.length ? `${f.totalResults} películas` : `${r.movies.length} películas`} ${filtersText(f.filters)}. Destacadas: `;
      const withProv = r.movies.filter((mv) => mv.providers?.available).slice(0, 4)
        .map((mv) => `«${mv.title}»: ${provNames([...(mv.providers.flatrate || []), ...(mv.providers.free || []), ...(mv.providers.ads || [])]).join(', ') || 'alquiler/compra'}`);
      return `${intro}${listTitles(intent.type === 'recommend' && f.pick ? r.movies.slice(1) : r.movies, 6)}.${withProv.length ? ` Disponibilidad en España: ${withProv.join('; ')}.` : ''}`;
    }
    case 'cinemas_city': {
      if (f.noCity) return 'Dime una ciudad o provincia (por ejemplo «cines de Valencia») o abre el mapa de cines.';
      if (!r.cinemas.length) return `No tengo cines registrados en «${f.city}» en los datos abiertos (OpenStreetMap/Wikidata).`;
      return `He encontrado ${f.total} cine${f.total === 1 ? '' : 's'} en ${f.city}: ${r.cinemas.slice(0, 8).map((c) => `${c.name}${c.address ? ` (${c.address})` : ''}`).join('; ')}. Fuente: ${r.cinemas[0].source}.`;
    }
    case 'movie_in_cinema_city': {
      const title = f.movie?.title || p.title;
      const parts = [];
      if (f.tmdbMissing) parts.push(f.tmdbMissing);
      if (f.movie && f.inCinemasES === false) parts.push(`Según TMDB, «${title}» no figura ahora mismo en la cartelera de España.`);
      if (f.noCity) return `${parts.join(' ')} Dime en qué ciudad quieres verla.`.trim();
      const verified = r.showtimes.filter((s) => s.sessions.length);
      if (verified.length) {
        parts.push(`Sesiones verificadas de «${title}» ${WHEN_LABEL[p.when] || 'hoy'} en ${f.city}: ` + verified.map((s) => `${s.cinema.name}: ${s.sessions.slice(0, 6).map((x) => new Date(x.start).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })).join(', ')} (${s.provider})`).join('; ') + '.');
      } else if (!r.cinemas.length) {
        parts.push(`No tengo cines registrados en «${f.city}».`);
      } else {
        const why = f.anyVerified ? `los proveedores consultados no publican sesiones de «${title}» ${WHEN_LABEL[p.when] || 'hoy'} en estos cines` : 'no hay ningún proveedor autorizado de horarios configurado';
        const links = r.showtimes.filter((s) => s.officialUrl).slice(0, 4).map((s) => `${s.cinema.name}: ${s.officialUrl}`);
        parts.push(`No he podido verificar sesiones de «${title}» en ${f.city} (${why}). Cines en ${f.city}: ${r.cinemas.slice(0, 6).map((c) => c.name).join(', ')}.${links.length ? ` Consulta horarios en sus webs oficiales: ${links.join('; ')}.` : ' Consulta la web oficial de cada cine.'}`);
      }
      return parts.join(' ');
    }
    case 'release_date': {
      const mv = f.movie;
      const es = f.upcomingES?.releaseDate;
      if (es) return `«${mv.title}» se estrena en cines de España el ${new Date(es).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })} (TMDB).`;
      if (!mv.releaseDate) return `TMDB todavía no tiene fecha de estreno para «${mv.title}».`;
      const past = Date.parse(mv.releaseDate) < Date.now();
      return `«${mv.title}» ${past ? 'se estrenó' : 'tiene previsto su estreno'} el ${new Date(mv.releaseDate).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })} (fecha de TMDB${mv.status ? `, estado: ${mv.status}` : ''}).`;
    }
    case 'search_movie': {
      if (!r.movies.length) return `No he encontrado películas para «${p.title || ''}».`;
      return `${f.corrected ? `Quizá quisiste decir «${f.corrected}». ` : ''}Resultados: ${listTitles(r.movies, 6)}.`;
    }
    default:
      return 'Soy CineVerso AI. Puedo decirte dónde ver una película en España, quién la protagoniza, buscar por género, década, duración o plataforma, encontrar cines por ciudad y recomendarte algo. ¿Qué te apetece ver?';
  }
}

// ── Contexto compacto para el LLM ──
function compactForLlm(intent, r) {
  const mv = (x) => ({
    titulo: x.title, año: x.year, nota: x.rating, generos: x.genres, sinopsis: short(x.overview, 200), estreno: x.releaseDate,
    ...(x.runtime ? { duracionMin: x.runtime } : {}),
    ...(x.providers ? { plataformasES: { suscripcion: provNames(x.providers.flatrate), gratis: provNames(x.providers.free), anuncios: provNames(x.providers.ads), alquiler: provNames(x.providers.rent), compra: provNames(x.providers.buy) } } : {}),
  });
  return {
    intencion: intent.type, parametros: intent.params,
    peliculas: r.movies.slice(0, 8).map(mv),
    personas: r.people.slice(0, 10).map((p) => ({ nombre: p.name, personaje: p.character || undefined, departamento: p.department || undefined })),
    cines: r.cinemas.slice(0, 10).map((c) => ({ nombre: c.name, direccion: c.address, ciudad: c.city, provincia: c.province, web: c.website, distanciaKm: c.distanceKm })),
    sesiones: r.showtimes.map((s) => ({ cine: s.cinema.name, verificadas: s.verified, proveedor: s.provider, motivo: s.reason, webOficial: s.officialUrl, horas: s.sessions.map((x) => x.start) })),
    datos: { total: r.facts.totalResults ?? r.facts.total, noEncontrado: r.facts.notFound, fechaEstrenoES: r.facts.upcomingES?.releaseDate, enCarteleraES: r.facts.inCinemasES },
    respuestaDeReferencia: composeAnswer(intent, r),
  };
}

function systemPrompt(data) {
  return [
    'Eres CineVerso AI, el asistente de una plataforma de cine en España. Responde en español, de forma breve, cálida y útil.',
    'Responde SOLO con los datos JSON proporcionados. No inventes títulos, fechas, notas, repartos, plataformas, cines ni horarios. Si faltan datos, dilo claramente.',
    'Los horarios de cine solo son válidos si "verificadas" es true; si no, explica que no se han podido verificar y remite a la web oficial del cine.',
    'La disponibilidad en plataformas procede de JustWatch vía TMDB. Puedes sugerir rutas de la web cuando ayuden.',
    SITE_MAP,
    `DATOS: ${JSON.stringify(data)}`,
  ].join('\n');
}

/** Ejecuta un turno de chat. send(evento, datos) escribe en el SSE. */
export async function runChat({ messages = [], model, context = {}, send, signal }) {
  const msgs = (Array.isArray(messages) ? messages : []).filter((x) => x && typeof x.content === 'string' && ['user', 'assistant'].includes(x.role)).slice(-12);
  const last = [...msgs].reverse().find((x) => x.role === 'user');
  if (!last) { send('error', { message: 'No hay ningún mensaje del usuario.' }); return; }
  const intent = await parseIntentSmart(last.content, context, { model, signal });
  send('intent', intent);

  let r;
  try {
    r = await executeIntent(intent, context);
  } catch (err) {
    const message = err.code === 'TMDB_NOT_CONFIGURED' ? err.message : `No he podido consultar los datos: ${err.message}`;
    send('error', { message, code: err.code || null });
    send('done', { llm: false, model: null, error: true });
    return;
  }
  const results = {};
  if (r.movies.length) results.movies = r.movies.slice(0, 8);
  if (r.cinemas.length) results.cinemas = r.cinemas;
  if (r.people.length) results.people = r.people;
  if (r.showtimes.length) results.showtimes = r.showtimes;
  if (r.providers) results.providers = r.providers;
  if (Object.keys(results).length) send('results', results);
  for (const a of r.actions) send('action', a);
  if (signal?.aborted) return;

  const backend = await ollama.resolveBackend(model);
  if (backend) {
    try {
      const data = compactForLlm(intent, r);
      const history = msgs.slice(-6).map((x) => ({ role: x.role, content: x.content.slice(0, 2000) }));
      const out = await ollama.chatStream({ backend, messages: [{ role: 'system', content: systemPrompt(data) }, ...history], onToken: (text) => send('token', { text }), signal });
      send('done', { llm: true, model: out.model, backend: out.backend });
      return;
    } catch (err) {
      if (signal?.aborted) return;
      send('token', { text: '\n\n' });
      const text = composeAnswer(intent, r);
      for (const chunk of text.match(/\S+\s*/g) || [text]) send('token', { text: chunk });
      send('done', { llm: false, model: null, notice: `La IA local falló (${err.message}); respuesta generada por el motor de búsqueda de CineVerso sin IA generativa.` });
      return;
    }
  }
  const text = composeAnswer(intent, r);
  for (const chunk of text.match(/\S+\s*/g) || [text]) {
    if (signal?.aborted) return;
    send('token', { text: chunk });
  }
  send('done', { llm: false, model: null, notice: NO_LLM_NOTICE });
}
