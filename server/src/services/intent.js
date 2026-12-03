// Comprensión de consultas en español DETERMINISTA (funciona sin LLM): reglas + diccionarios + coincidencia difusa.
import { CATEGORIES, CATEGORY_BY_SLUG, CATEGORY_SYNONYMS, ES_PLATFORMS } from '../../../shared/categories.js';
import { normalize, fuzzyScore } from '../lib/text.js';
import { findPlace, cityIndex } from './cinemas.js';

export const COMMON_ES_PROVIDERS = [8, 119, 337, 1899, 2, 350, 149, 63, 1773, 35, 3];

const PLATFORM_ALIASES = [
  ['netflix', 8], ['amazon prime video', 119], ['prime video', 119], ['amazon prime', 119], ['amazon', 119], ['prime', 119],
  ['disney plus', 337], ['disney', 337], ['hbo max', 1899], ['hbo', 1899], ['max', 1899],
  ['apple tv plus', 350], ['apple tv', 350], ['apple', 350], ['movistar plus', 149], ['movistar', 149], ['filmin', 63],
  ['skyshowtime', 1773], ['sky showtime', 1773], ['rakuten tv', 35], ['rakuten', 35], ['google play', 3],
  ['rtve play', 541], ['rtve', 541], ['pluto tv', 300], ['pluto', 300],
];
const PLATFORM_NAME = Object.fromEntries(ES_PLATFORMS.map((p) => [p.id, p.name]));

const NUM_WORDS = { una: 1, un: 1, dos: 2, tres: 3, cuatro: 4 };
const DECADE_WORDS = { setenta: 1970, ochenta: 1980, noventa: 1990, '2000': 2000, 'dos mil': 2000, sesenta: 1960, cincuenta: 1950, cuarenta: 1940, treinta: 1930, veinte: 1920 };
const WHEN = [['tonight', /\besta noche\b/], ['afternoon', /\besta tarde\b/], ['tomorrow', /\bmanana\b/], ['today', /\bhoy\b/]];
const COUNTRY_WORDS = [[/\b(espanolas?|cine espanol)\b/, 'ES'], [/\bcoreanas?\b/, 'KR'], [/\bfrancesas?\b/, 'FR'], [/\bitalianas?\b/, 'IT'], [/\bmexicanas?\b/, 'MX'], [/\bargentinas?\b/, 'AR']];

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasWord = (n, phrase) => new RegExp(`(^| )${esc(phrase)}( |$)`).test(n);

// Recupera del texto original (con mayúsculas/tildes) la frase normalizada indicada.
function recover(raw, normPhrase) {
  const target = normalize(normPhrase).split(' ').filter(Boolean);
  if (!target.length) return '';
  const toks = [];
  raw.split(/\s+/).forEach((w, i) => normalize(w).split(' ').filter(Boolean).forEach((t) => toks.push({ t, i, w })));
  const words = raw.split(/\s+/);
  for (let s = 0; s + target.length <= toks.length; s++) {
    let ok = true;
    for (let k = 0; k < target.length; k++) if (toks[s + k].t !== target[k]) { ok = false; break; }
    if (ok) {
      const out = words.slice(toks[s].i, toks[s + target.length - 1].i + 1).join(' ');
      return out.replace(/^[¿¡"'«“(\s]+|[?!.,;:"'»”)\s]+$/g, '').trim();
    }
  }
  return target.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
}

const TITLE_EDGE_STRIP = [
  /^(la |una |el )?(pelicula|peli|film|filme|serie)( de)? /, /^(a |al )/,
  / (online|en streaming|en linea|en internet|en espana|legalmente|legal|gratis|gratuitamente|hoy|ahora|esta noche|esta tarde|manana)$/,
  / (pelicula|peli)$/,
];
function cleanTitle(nTitle) {
  let t = nTitle.trim();
  for (let i = 0; i < 3; i++) for (const re of TITLE_EDGE_STRIP) t = t.replace(re, '').trim();
  return t;
}
const isThisMovie = (t) => !t || /^(esta|esa|la|este|ese)( pelicula| peli| film)?$/.test(t) || t === 'pelicula';

function titleParams(raw, nTitle, context) {
  const t = cleanTitle(nTitle);
  if (isThisMovie(t) && context?.movieId) return { title: null, movieId: Number(context.movieId) };
  return { title: recover(raw, t) || null };
}

/** Detecta la ciudad mencionada (provincias/capitales, municipios con cines o palabra tras «en/de»). */
export function extractCity(text) {
  const raw = String(text || '');
  let n = normalize(raw);
  for (const [, re] of WHEN) n = n.replace(re, ' ').replace(/\s+/g, ' ').trim();
  n = n.replace(/\b(por la tarde|por la noche|por la manana|este fin de semana|el fin de semana)\b/g, '').trim();
  const cities = cityIndex();
  const m = n.match(/(?:^| )(?:en|de|cerca de|por|para) (?:la ciudad de |la provincia de )?([a-z0-9 ]+)$/);
  const tail = m ? m[1].trim() : '';
  const words = tail.split(' ').filter(Boolean);
  for (let len = Math.min(5, words.length); len >= 1; len--) {
    const cand = words.slice(0, len).join(' ');
    const place = findPlace(cand);
    if (place) return place.matched === 'province' && normalize(place.province) === cand ? place.province : (place.matched === 'capital' ? place.capital : recover(raw, cand));
    if (cities.has(cand)) return cities.get(cand);
  }
  // Cualquier provincia/capital o municipio con cines mencionado en el texto
  for (const [nc, orig] of cities) if (nc.length >= 4 && hasWord(n, nc)) return orig;
  if (words.length && words.length <= 4 && !/^(un|una|el|la|los|las|mi|tu)$/.test(words[0])) return recover(raw, words.join(' '));
  return null;
}

function detectWhen(n) {
  for (const [k, re] of WHEN) if (re.test(n)) return k;
  return null;
}

/** Extrae filtros de descubrimiento (géneros, categoría, décadas, años, duración, nota, plataformas, país). */
export function detectFilters(n, raw = n) {
  const params = {};
  // Categorías / géneros (sinónimo más largo primero)
  const hits = [];
  for (const [slug, syns] of Object.entries(CATEGORY_SYNONYMS)) {
    for (const s of syns) { const ns = normalize(s); if (ns && hasWord(n, ns)) hits.push({ slug, len: ns.length }); }
  }
  for (const c of CATEGORIES) { const nn = normalize(c.name); if (nn && hasWord(n, nn)) hits.push({ slug: c.slug, len: nn.length }); }
  hits.sort((a, b) => b.len - a.len);
  const slugs = [...new Set(hits.map((h) => h.slug))];
  if (slugs.length) {
    params.category = slugs[0];
    const genres = new Set();
    for (const s of slugs.slice(0, 2)) {
      const g = CATEGORY_BY_SLUG[s]?.query?.with_genres;
      if (g) String(g).split(/[,|]/).forEach((x) => genres.add(Number(x)));
    }
    if (genres.size) params.genres = [...genres];
  }
  // Décadas
  let dm = n.match(/\b(?:anos|decada de(?: los)?|de los|los) (\d{2}|19\d0|20\d0|setenta|ochenta|noventa|sesenta|cincuenta|cuarenta|treinta|veinte|dos mil)\b/)
    || n.match(/\b(19\d0|20\d0)s\b/) || n.match(/\b(\d0)s\b/);
  if (dm) {
    let d = DECADE_WORDS[dm[1]] ?? Number(dm[1]);
    if (d < 100) d = d >= 30 ? 1900 + d : 2000 + d;
    if (d >= 1900 && d <= 2030 && d % 10 === 0) { params.decade = d; params.yearFrom = d; params.yearTo = d + 9; } else dm = null;
  }
  if (!dm) {
    const between = n.match(/\bentre (19\d\d|20\d\d) y (19\d\d|20\d\d)\b/);
    const since = n.match(/\b(?:desde|a partir de|posteriores a|despues de) (19\d\d|20\d\d)\b/);
    const before = n.match(/\b(?:antes de|anteriores a|hasta) (19\d\d|20\d\d)\b/);
    const year = n.match(/\b(?:de|del|en|ano|estrenadas en|estrenada en) (19[0-9]\d|20[0-4]\d)\b/) || n.match(/(?:^| )(19[7-9]\d|20[0-4]\d)$/);
    if (between) { params.yearFrom = Number(between[1]); params.yearTo = Number(between[2]); }
    else {
      if (since) params.yearFrom = Number(since[1]) + (/despues|posteriores/.test(since[0]) ? 1 : 0);
      if (before) params.yearTo = Number(before[1]) - (/antes|anteriores/.test(before[0]) ? 1 : 0);
      if (!since && !before && year) { params.yearFrom = Number(year[1]); params.yearTo = Number(year[1]); }
    }
  }
  // Duración
  const lraw = String(raw).toLowerCase();
  let rm;
  if ((rm = n.match(/\bmenos de (una|un|dos|tres|cuatro|\d) horas?( y media)?\b/))) params.runtimeMax = ((NUM_WORDS[rm[1]] ?? Number(rm[1])) * 60) + (rm[2] ? 30 : 0);
  else if (/\bmenos de (una )?hora y media\b/.test(n)) params.runtimeMax = 90;
  else if ((rm = n.match(/\bmenos de (\d{2,3}) ?(?:min|minutos)\b/))) params.runtimeMax = Number(rm[1]);
  else if ((rm = lraw.match(/<\s*(\d{2,3})\s*(?:min|minutos|m\b)?/))) params.runtimeMax = Number(rm[1]);
  else if (/\b(cortas|corta|breves|que no duren mucho|que no sean largas)\b/.test(n)) params.runtimeMax = 100;
  if ((rm = n.match(/\bmas de (una|un|dos|tres|\d) horas?\b/))) params.runtimeMin = (NUM_WORDS[rm[1]] ?? Number(rm[1])) * 60;
  // Valoración
  const rr = lraw.match(/(?:m[aá]s de|nota (?:de |superior a |mayor (?:que|de) |m[ií]nima (?:de )?)|por encima de|al menos un?|puntuaci[oó]n (?:de )?|minimo un?|con un?)\s*(\d{1,2}(?:[.,]\d)?)(?!\s*(?:h\b|horas?|min|minutos|a[nñ]os|\d))/);
  if (rr && Number(rr[1].replace(',', '.')) <= 10) params.minRating = Number(rr[1].replace(',', '.'));
  else if (/\b(bien valoradas?|mejor valoradas?|bien puntuadas?|buenas criticas|aclamadas?|obras maestras|las mejores|mejores)\b/.test(n)) params.minRating = 7;
  if (params.minRating) params.minVotes = 200;
  if (/\b(mejor valoradas?|las mejores|mejores)\b/.test(n)) params.sort = 'rating';
  else if (/\b(mas recientes|recientes|nuevas|ultimas|novedades|estrenos recientes)\b/.test(n)) params.sort = 'date';
  else if (/\b(populares|mas vistas|de moda|taquilleras)\b/.test(n)) params.sort = 'popularity';
  // Plataformas
  const prov = [];
  let rest = ` ${n} `;
  for (const [alias, id] of PLATFORM_ALIASES) {
    if (hasWord(rest.trim(), alias)) { if (!prov.includes(id)) prov.push(id); rest = rest.replace(` ${alias} `, ' '); }
  }
  if (prov.length) { params.providers = prov; params.providerNames = prov.map((id) => PLATFORM_NAME[id] || String(id)); }
  if (/\b(disponibles? en espana|en espana|que pueda ver en espana|que se pueda ver en espana)\b/.test(n)) params.onlyAvailableES = true;
  if (/\bgratis\b|\bgratuitas?\b|\bsin pagar\b/.test(n)) params.monetization = ['free', 'ads'];
  for (const [re, cc] of COUNTRY_WORDS) if (re.test(n)) { params.country = cc; break; }
  return params;
}

const FILTER_KEYS = ['category', 'genres', 'yearFrom', 'yearTo', 'runtimeMax', 'runtimeMin', 'minRating', 'providers', 'onlyAvailableES', 'country', 'monetization'];
const countFilters = (p) => FILTER_KEYS.filter((k) => p[k] != null && !(k === 'genres' && p.category)).length;

function discoverNavigate(p) {
  const qs = new URLSearchParams();
  if (p.genres?.length) qs.set('genres', p.genres.join(','));
  if (p.yearFrom) qs.set('yearFrom', p.yearFrom);
  if (p.yearTo) qs.set('yearTo', p.yearTo);
  if (p.runtimeMax) qs.set('runtimeMax', p.runtimeMax);
  if (p.minRating) qs.set('minRating', p.minRating);
  if (p.providers?.length) qs.set('providers', p.providers.join(','));
  if (p.sort) qs.set('sort', p.sort);
  const onlyCategory = p.category && countFilters(p) === 1;
  return onlyCategory ? `/categoria/${p.category}` : `/peliculas?${qs}`;
}

const out = (type, params, confidence) => ({ type, params, confidence: Math.round(confidence * 100) / 100, source: 'rules' });

/** parseIntent(text, context?) → { type, params, confidence, source: 'rules' } */
export function parseIntent(text, context = {}) {
  const raw = String(text || '').trim().slice(0, 500);
  let n = normalize(raw);
  if (!n) return out('smalltalk', {}, 0);
  if (/^(hola|buenas( tardes| noches| dias)?|buenos dias|hey|gracias|muchas gracias|adios|hasta luego|que tal|como estas|quien eres|que eres|que puedes hacer|ayuda|ayudame|ok|vale|genial|perfecto)$/.test(n)) return out('smalltalk', {}, 0.9);
  n = n.replace(/^(hola|buenas|oye|por favor|porfa)( cineverso)? /, '').trim();
  const when = detectWhen(n);

  // Navegación explícita
  if (/\b(mis )?favorit[oa]s\b/.test(n) && !/\bpeliculas? favoritas? de\b/.test(n)) return out('navigate', { to: '/favoritos', label: 'Mis favoritos' }, 0.95);
  if (/\b(abre|abrir|muestrame|ensename|ir a|llevame a|ver)( el)? mapa\b/.test(n) || /^(abre |abrir |ir a |llevame a |muestrame )?(los |el mapa de )?cines$/.test(n)) return out('navigate', { to: '/cines', label: 'Cines de España' }, 0.9);
  if (/\brecomendador\b|\bque vemos hoy\b/.test(n)) return out('navigate', { to: '/recomendador', label: 'Recomendador' }, 0.9);
  if (/^(ir al? |volver al? |llevame al? |abre (el |la )?)?(inicio|portada|home|pagina principal)$/.test(n)) return out('navigate', { to: '/', label: 'Inicio' }, 0.9);
  if (/^(abre |ir a |llevame a |muestrame )?(la seccion )?donde ver$/.test(n)) return out('navigate', { to: '/donde-ver', label: 'Dónde ver' }, 0.9);
  if (/^(abre |ir a |muestrame )?(las )?categorias$/.test(n)) return out('navigate', { to: '/categorias', label: 'Categorías' }, 0.9);
  if (/\bestado (del|de la) (sistema|servidor|plataforma|web)\b/.test(n)) return out('navigate', { to: '/estado', label: 'Estado del sistema' }, 0.85);

  // Película concreta en un cine de una ciudad
  let m = n.match(/\bver (.+?) en (?:un |el |algun |los |unos |algunos )?cines? (?:de |en |cerca de |por )?(.+)$/);
  if (m && !/^(peliculas?|pelis|algo)\b/.test(m[1])) {
    const city = extractCity(`en ${recover(raw, m[2])}`) || extractCity(raw);
    return out('movie_in_cinema_city', { ...titleParams(raw, m[1], context), city, when: when || 'today' }, 0.9);
  }
  // Ver gratis legalmente
  if (/\bgratis\b|\bgratuitamente\b|\bsin pagar\b/.test(n)) {
    m = n.match(/\b(?:ver|veo|mirar|encontrar) (.+?) (?:gratis|gratuitamente|sin pagar)\b/) || n.match(/\b(?:gratis|gratuitamente)(?: y legal(?:mente)?)? (?:a |la pelicula )?(.+)$/);
    const t = m ? cleanTitle(m[1]) : '';
    if (t && !/^(peliculas?|pelis|algo|cine)\b/.test(t)) return out('free_legal', { ...titleParams(raw, t, context), monetization: ['free', 'ads'] }, 0.85);
  }
  // Dónde ver
  m = n.match(/\bdonde (?:puedo |podria |se puede |puedes |podemos |la puedo |lo puedo )?(?:ver|veo|encontrar|ver online|mirar|ponen|echan|dan) (.+)$/)
    || n.match(/\ben (?:que|cual|cuales) plataformas? (?:esta|estan|hay|puedo ver|se puede ver|ponen|echan|tienen|tiene|dan|ver) (.+)$/)
    || n.match(/\b(?:que|cual|cuales) plataformas? (?:tiene|tienen|ofrece|ofrecen|emite|emiten) (.+)$/)
    || n.match(/^(.+?) (?:esta|estan) en (?:alguna|que) plataforma/);
  if (m) {
    const t = cleanTitle(m[1]);
    const f = detectFilters(n, raw);
    if (/^(peliculas?|pelis|algo|series?)\b/.test(t) && countFilters(f)) return out('discover', { ...f, navigateTo: discoverNavigate(f) }, 0.75);
    if (t || context?.movieId) return out('where_to_watch', titleParams(raw, t.replace(/ en (netflix|hbo|max|disney|prime|amazon|filmin|movistar).*$/, ''), context), 0.9);
  }
  if (/\bdonde (puedo )?ver\b$/.test(n)) return out('navigate', { to: '/donde-ver', label: 'Dónde ver' }, 0.7);

  // Reparto
  m = n.match(/\b(?:quien|quienes) (?:protagoniza|protagonizan|sale|salen|actua|actuan|aparece|aparecen|trabaja|trabajan|interpreta|interpretan)(?: en)? (.+)$/)
    || n.match(/\b(?:reparto|elenco|actores|actrices|interpretes|protagonistas|cast) (?:de|del) (.+)$/);
  if (m) return out('cast', titleParams(raw, m[1].replace(/^la pelicula /, ''), context), 0.9);
  m = n.match(/\bquien (?:dirigio|ha dirigido|dirige|es el director de|fue el director de) (.+)$/) || n.match(/\b(?:director|directora) de (.+)$/);
  if (m && !/\bpeliculas\b/.test(m[1])) return out('cast', { ...titleParams(raw, m[1], context), role: 'director' }, 0.85);

  // Filmografía como director
  m = n.match(/\b(?:que|cuales) peliculas (?:ha|han|a) dirigido (.+)$/) || n.match(/\bpeliculas dirigidas por (.+)$/)
    || n.match(/\bque (?:ha|a) dirigido (.+)$/) || n.match(/\bfilmografia (?:como director[a]? )de (.+)$/) || n.match(/\bpeliculas del director (.+)$/);
  if (m) return out('director_filmography', { person: recover(raw, m[1].replace(/ (como director|en total|hasta ahora)$/, '')) }, 0.9);

  // Fecha de estreno
  m = n.match(/\bcuando (?:se )?(?:estrena|estrenan|sale|salen|llega|llegan|se estreno|salio)(?: a| en)?(?: los)?(?: cines?| espana| netflix)?(?: la pelicula)? (.+)$/)
    || n.match(/\bfecha de (?:estreno|lanzamiento|salida) (?:de |del )?(.+)$/);
  if (m) return out('release_date', titleParams(raw, m[1].replace(/ (en espana|en cines|en los cines)$/, ''), context), 0.9);

  // Cines en una ciudad
  if (/\bcines?\b|\bsalas de cine\b|\bmulticines\b/.test(n) && !/\bcine (de|espanol|clasico|negro|independiente|experimental|belico|historico|deportivo|familiar|distopico|apocaliptico|coreano|frances)\b/.test(n.replace(/\bcines? (de|en) [a-z]+$/, ''))) {
    const city = extractCity(raw);
    return out('cinemas_city', { city, when }, city ? 0.9 : 0.6);
  }

  // Recomendación
  if (/\b(que me recomiendas|recomiendame|recomiendas|recomendacion|recomendaciones|sorprendeme|no se que ver|que (pelicula )?(puedo|podria|deberia) ver( hoy| esta noche)?$|que veo( hoy| esta noche)?$|algo para ver)\b/.test(n)) {
    const f = detectFilters(n, raw);
    return out('recommend', f, countFilters(f) ? 0.85 : 0.8);
  }

  // Descubrimiento por filtros
  const f = detectFilters(n, raw);
  const nf = countFilters(f);
  const personM = n.match(/\b(?:peliculas?|pelis|filmografia|trabajos)(?: de| con| en las que (?:sale|aparece|actua))? ([a-z]+(?: [a-z]+){1,3})$/)
    || n.match(/\bprotagonizadas por ([a-z]+(?: [a-z]+){0,3})$/);
  if (personM) {
    const cand = personM[1];
    const onlyFilters = detectFilters(cand, cand);
    if (!countFilters(onlyFilters) && !/^(los|las|el|la|anos|hoy|ahora|accion|estreno|estrenos)\b/.test(cand)) {
      return out('person_filmography', { person: recover(raw, cand) }, 0.8);
    }
  }
  if (nf) return out('discover', { ...f, navigateTo: discoverNavigate(f) }, Math.min(0.95, 0.6 + nf * 0.1));

  // Búsqueda de película
  m = n.match(/\b(?:busca|buscar|busco|encuentra|encuentrame|informacion (?:sobre|de)|info de|ficha de|sinopsis de|de que (?:va|trata)|habla(?:me)? de|datos de)(?: la pelicula| el film| la peli)? (.+)$/);
  if (m) return out('search_movie', titleParams(raw, m[1], context), 0.75);
  if (/^(que|quien|como|cuando|donde|por que|cual)\b/.test(n)) return out('smalltalk', {}, 0.35);
  const words = n.split(' ');
  if (words.length <= 7) return out('search_movie', titleParams(raw, n, context), 0.45);
  return out('search_movie', { title: recover(raw, n) }, 0.3);
}

// Utilidad para fusionar la salida del LLM con las reglas (sin inventar campos desconocidos).
export function intentFromLlm(obj, rules) {
  const allowed = ['search_movie', 'where_to_watch', 'free_legal', 'cast', 'director_filmography', 'person_filmography', 'discover', 'cinemas_city', 'movie_in_cinema_city', 'release_date', 'recommend', 'navigate', 'smalltalk'];
  if (!obj || !allowed.includes(obj.type)) return null;
  const p = { ...rules.params };
  const str = (v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 120) : null);
  if (str(obj.title)) p.title = str(obj.title);
  if (str(obj.person)) p.person = str(obj.person);
  if (str(obj.city)) p.city = str(obj.city);
  const nums = (v) => (Array.isArray(v) ? v.map(Number).filter(Number.isFinite) : null);
  if (nums(obj.genres)?.length) p.genres = nums(obj.genres);
  if (nums(obj.providers)?.length) p.providers = nums(obj.providers);
  for (const k of ['yearFrom', 'yearTo', 'runtimeMax']) if (Number.isFinite(Number(obj[k])) && obj[k] !== null && obj[k] !== '') p[k] = Number(obj[k]);
  return { type: obj.type, params: p, confidence: 0.7, source: 'llm' };
}

export { fuzzyScore };
