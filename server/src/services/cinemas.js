// Cines de España: OpenStreetMap (Overpass) como fuente principal + Wikidata (SPARQL) como respaldo y enriquecimiento.
// Nunca se inventan cines: solo se guardan elementos reales con coordenadas y nombre.
import fs from 'node:fs';
import path from 'node:path';
import { db, kvGet, kvSet } from '../db.js';
import { config, ROOT } from '../config.js';
import { fetchJson } from '../lib/http.js';
import { normalize, fuzzyScore } from '../lib/text.js';

export const SEED_PATH = path.join(ROOT, 'data', 'cinemas.seed.json');
const EXTRA_OVERPASS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const WIKIDATA_SPARQL = 'https://query.wikidata.org/sparql';

// ── Provincias (prefijo postal INE → provincia, comunidad autónoma, capital y coordenadas) ──
export const PROVINCES = [
  ['01', 'Álava', 'País Vasco', 'Vitoria-Gasteiz', 42.8467, -2.6716, ['araba', 'alava', 'vitoria']],
  ['02', 'Albacete', 'Castilla-La Mancha', 'Albacete', 38.9943, -1.8585],
  ['03', 'Alicante', 'Comunitat Valenciana', 'Alicante', 38.3452, -0.4810, ['alacant']],
  ['04', 'Almería', 'Andalucía', 'Almería', 36.8340, -2.4637],
  ['05', 'Ávila', 'Castilla y León', 'Ávila', 40.6566, -4.6818],
  ['06', 'Badajoz', 'Extremadura', 'Badajoz', 38.8794, -6.9707],
  ['07', 'Illes Balears', 'Illes Balears', 'Palma', 39.5696, 2.6502, ['baleares', 'islas baleares', 'mallorca', 'palma de mallorca']],
  ['08', 'Barcelona', 'Cataluña', 'Barcelona', 41.3874, 2.1686],
  ['09', 'Burgos', 'Castilla y León', 'Burgos', 42.3439, -3.6969],
  ['10', 'Cáceres', 'Extremadura', 'Cáceres', 39.4753, -6.3724],
  ['11', 'Cádiz', 'Andalucía', 'Cádiz', 36.5271, -6.2886],
  ['12', 'Castellón', 'Comunitat Valenciana', 'Castellón de la Plana', 39.9864, -0.0513, ['castello', 'castellon de la plana']],
  ['13', 'Ciudad Real', 'Castilla-La Mancha', 'Ciudad Real', 38.9848, -3.9274],
  ['14', 'Córdoba', 'Andalucía', 'Córdoba', 37.8882, -4.7794],
  ['15', 'A Coruña', 'Galicia', 'A Coruña', 43.3623, -8.4115, ['la coruna', 'coruna']],
  ['16', 'Cuenca', 'Castilla-La Mancha', 'Cuenca', 40.0704, -2.1374],
  ['17', 'Girona', 'Cataluña', 'Girona', 41.9794, 2.8214, ['gerona']],
  ['18', 'Granada', 'Andalucía', 'Granada', 37.1773, -3.5986],
  ['19', 'Guadalajara', 'Castilla-La Mancha', 'Guadalajara', 40.6337, -3.1667],
  ['20', 'Gipuzkoa', 'País Vasco', 'Donostia-San Sebastián', 43.3183, -1.9812, ['guipuzcoa', 'san sebastian', 'donostia']],
  ['21', 'Huelva', 'Andalucía', 'Huelva', 37.2614, -6.9447],
  ['22', 'Huesca', 'Aragón', 'Huesca', 42.1401, -0.4089],
  ['23', 'Jaén', 'Andalucía', 'Jaén', 37.7796, -3.7849],
  ['24', 'León', 'Castilla y León', 'León', 42.5987, -5.5671],
  ['25', 'Lleida', 'Cataluña', 'Lleida', 41.6176, 0.6200, ['lerida']],
  ['26', 'La Rioja', 'La Rioja', 'Logroño', 42.4627, -2.4450, ['rioja']],
  ['27', 'Lugo', 'Galicia', 'Lugo', 43.0097, -7.5568],
  ['28', 'Madrid', 'Comunidad de Madrid', 'Madrid', 40.4168, -3.7038],
  ['29', 'Málaga', 'Andalucía', 'Málaga', 36.7213, -4.4214],
  ['30', 'Murcia', 'Región de Murcia', 'Murcia', 37.9922, -1.1307],
  ['31', 'Navarra', 'Comunidad Foral de Navarra', 'Pamplona', 42.8125, -1.6458, ['nafarroa', 'iruna']],
  ['32', 'Ourense', 'Galicia', 'Ourense', 42.3358, -7.8639, ['orense']],
  ['33', 'Asturias', 'Principado de Asturias', 'Oviedo', 43.3614, -5.8494],
  ['34', 'Palencia', 'Castilla y León', 'Palencia', 42.0095, -4.5288],
  ['35', 'Las Palmas', 'Canarias', 'Las Palmas de Gran Canaria', 28.1235, -15.4363, ['gran canaria']],
  ['36', 'Pontevedra', 'Galicia', 'Pontevedra', 42.4310, -8.6444],
  ['37', 'Salamanca', 'Castilla y León', 'Salamanca', 40.9701, -5.6635],
  ['38', 'Santa Cruz de Tenerife', 'Canarias', 'Santa Cruz de Tenerife', 28.4636, -16.2518, ['tenerife']],
  ['39', 'Cantabria', 'Cantabria', 'Santander', 43.4623, -3.8099],
  ['40', 'Segovia', 'Castilla y León', 'Segovia', 40.9429, -4.1088],
  ['41', 'Sevilla', 'Andalucía', 'Sevilla', 37.3891, -5.9845, ['seville']],
  ['42', 'Soria', 'Castilla y León', 'Soria', 41.7665, -2.4790],
  ['43', 'Tarragona', 'Cataluña', 'Tarragona', 41.1189, 1.2445],
  ['44', 'Teruel', 'Aragón', 'Teruel', 40.3456, -1.1065],
  ['45', 'Toledo', 'Castilla-La Mancha', 'Toledo', 39.8628, -4.0273],
  ['46', 'Valencia', 'Comunitat Valenciana', 'Valencia', 39.4699, -0.3763, ['valencia ciudad', 'valencia']],
  ['47', 'Valladolid', 'Castilla y León', 'Valladolid', 41.6523, -4.7245],
  ['48', 'Bizkaia', 'País Vasco', 'Bilbao', 43.2630, -2.9350, ['vizcaya']],
  ['49', 'Zamora', 'Castilla y León', 'Zamora', 41.5034, -5.7467],
  ['50', 'Zaragoza', 'Aragón', 'Zaragoza', 41.6488, -0.8891],
  ['51', 'Ceuta', 'Ceuta', 'Ceuta', 35.8894, -5.3213],
  ['52', 'Melilla', 'Melilla', 'Melilla', 35.2923, -2.9381],
].map(([code, province, region, capital, lat, lon, aliases = []]) => ({ code, province, region, capital, lat, lon, aliases }));

const PROVINCE_BY_CODE = Object.fromEntries(PROVINCES.map((p) => [p.code, p]));

export function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371, toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function provinceFromPostcode(pc) {
  const m = String(pc || '').trim().match(/^(\d{2})\d{3}$/);
  return m ? PROVINCE_BY_CODE[m[1]] || null : null;
}
export function nearestProvince(lat, lon) {
  let best = null, bestD = Infinity;
  for (const p of PROVINCES) {
    const d = haversineKm(lat, lon, p.lat, p.lon);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}
/** Busca una provincia por nombre de provincia, capital o alias (tolerante a tildes y erratas leves). */
export function findPlace(name) {
  const n = normalize(name);
  if (!n) return null;
  for (const p of PROVINCES) {
    if (normalize(p.province) === n) return { ...p, matched: 'province' };
    if (normalize(p.capital) === n) return { ...p, matched: 'capital' };
    if (p.aliases.some((a) => normalize(a) === n)) return { ...p, matched: 'alias' };
  }
  let best = null, bestS = 0;
  for (const p of PROVINCES) {
    for (const cand of [p.province, p.capital, ...p.aliases]) {
      const s = fuzzyScore(n, cand);
      if (s > bestS && normalize(cand).length >= 4) { bestS = s; best = p; }
    }
  }
  return bestS >= 0.86 ? { ...best, matched: 'fuzzy' } : null;
}

// ── Esquema ──
db.exec(`
CREATE TABLE IF NOT EXISTS cinemas (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, brand TEXT, operator TEXT, street TEXT, housenumber TEXT, postcode TEXT,
  city TEXT, province TEXT, region TEXT, lat REAL NOT NULL, lon REAL NOT NULL, website TEXT, phone TEXT, screens INTEGER,
  wheelchair TEXT, image TEXT, source TEXT NOT NULL, source_url TEXT, updated_at TEXT NOT NULL, search_text TEXT
);
CREATE INDEX IF NOT EXISTS idx_cinemas_province ON cinemas(province);
CREATE INDEX IF NOT EXISTS idx_cinemas_city ON cinemas(city);
`);

const COLS = ['id', 'name', 'brand', 'operator', 'street', 'housenumber', 'postcode', 'city', 'province', 'region', 'lat', 'lon',
  'website', 'phone', 'screens', 'wheelchair', 'image', 'source', 'source_url', 'updated_at', 'search_text'];

let memo = null; // caché en memoria de todas las filas (unos pocos miles como mucho)
function allRows() {
  if (!memo) memo = db.prepare('SELECT * FROM cinemas').all();
  return memo;
}

function searchText(c) {
  return normalize([c.name, c.brand, c.operator, c.city, c.province, c.region, c.postcode, c.street].filter(Boolean).join(' '));
}

function replaceAll(cinemas, meta) {
  const ins = db.prepare(`INSERT OR REPLACE INTO cinemas(${COLS.join(',')}) VALUES(${COLS.map(() => '?').join(',')})`);
  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM cinemas');
    for (const c of cinemas) {
      const row = { ...c, search_text: searchText(c) };
      ins.run(...COLS.map((k) => (row[k] === undefined ? null : row[k])));
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  memo = null;
  kvSet('dataset:cinemas', { updatedAt: meta.updatedAt, count: cinemas.length, source: meta.source });
}

// Carga inicial desde el seed (generado con datos reales) si la tabla está vacía.
function loadSeedIfEmpty() {
  const n = db.prepare('SELECT COUNT(*) AS n FROM cinemas').get().n;
  if (n > 0 || !fs.existsSync(SEED_PATH)) return;
  try {
    const seed = JSON.parse(fs.readFileSync(SEED_PATH, 'utf8'));
    if (!Array.isArray(seed.cinemas) || !seed.cinemas.length) return;
    replaceAll(seed.cinemas.map((c) => ({ ...c, updated_at: c.updated_at || seed.generatedAt })), { updatedAt: seed.generatedAt, source: seed.source });
    console.log(`[cinemas] ${seed.cinemas.length} cines cargados desde el seed (${seed.source}, ${seed.generatedAt})`);
  } catch (err) {
    console.error('[cinemas] no se pudo cargar el seed:', err.message);
  }
}
loadSeedIfEmpty();

// ── Formato público (contrato Cinema) ──
export function toCinema(r, distanceKm) {
  const line1 = [r.street, r.housenumber].filter(Boolean).join(', ');
  const line2 = [r.postcode, r.city].filter(Boolean).join(' ');
  const address = [line1, line2].filter(Boolean).join(', ') || null;
  const out = {
    id: r.id, name: r.name, brand: r.brand || null, operator: r.operator || null, address,
    street: r.street || null, housenumber: r.housenumber || null, postcode: r.postcode || null,
    city: r.city || null, province: r.province || null, region: r.region || null, lat: r.lat, lon: r.lon,
    website: r.website || null, phone: r.phone || null, screens: r.screens ?? null, wheelchair: r.wheelchair || null,
    image: r.image || null, source: r.source, sourceUrl: r.source_url, updatedAt: r.updated_at,
  };
  if (distanceKm != null) out.distanceKm = Math.round(distanceKm * 100) / 100;
  return out;
}

/** Índice de municipios presentes en la tabla: normalizado → nombre original. */
export function cityIndex() {
  const m = new Map();
  for (const r of allRows()) if (r.city) m.set(normalize(r.city), r.city);
  return m;
}

export function cinemaCount() {
  return db.prepare('SELECT COUNT(*) AS n FROM cinemas').get().n;
}
export function datasetMeta() {
  const meta = kvGet('dataset:cinemas', null);
  const updatedAt = meta?.updatedAt || null;
  const stale = updatedAt ? Date.now() - Date.parse(updatedAt) > 14 * 86400000 : true;
  return { updatedAt, source: meta?.source || null, count: meta?.count ?? cinemaCount(), stale };
}

export function getCinema(id) {
  const r = db.prepare('SELECT * FROM cinemas WHERE id = ?').get(String(id));
  return r ? toCinema(r) : null;
}

export function listRegions() {
  const map = new Map();
  for (const r of allRows()) {
    const region = r.region || 'Sin comunidad asignada';
    if (!map.has(region)) map.set(region, { region, count: 0, provinces: new Map() });
    const g = map.get(region);
    g.count++;
    const prov = r.province || 'Sin provincia';
    g.provinces.set(prov, (g.provinces.get(prov) || 0) + 1);
  }
  return [...map.values()]
    .map((g) => ({ region: g.region, count: g.count, provinces: [...g.provinces].map(([province, count]) => ({ province, count })).sort((a, b) => b.count - a.count) }))
    .sort((a, b) => b.count - a.count);
}

const eqLoose = (a, b) => {
  const x = normalize(a), y = normalize(b);
  return Boolean(x && y) && (x === y || fuzzyScore(x, y) >= 0.9 && Math.abs(x.length - y.length) <= 2);
};

/**
 * Búsqueda de cines. Devuelve { total, results: Cinema[] }.
 * - q: difusa sobre nombre/marca/ciudad/provincia/código postal.
 * - city/province/region/postcode: filtros (postcode por prefijo).
 * - lat/lon (+radius km): distancia haversine, ordenado por cercanía.
 */
export function searchCinemas({ q, city, province, region, postcode, lat, lon, radius = 25, limit = 50 } = {}) {
  let rows = allRows();
  const hasGeo = Number.isFinite(Number(lat)) && Number.isFinite(Number(lon)) && lat !== '' && lon !== '' && lat != null && lon != null;
  const la = Number(lat), lo = Number(lon), rad = Math.max(0.5, Math.min(Number(radius) || 25, 1000));
  limit = Math.max(1, Math.min(Number(limit) || 50, 2000));

  if (region) rows = rows.filter((r) => eqLoose(r.region, region));
  if (province) {
    const place = findPlace(province);
    rows = rows.filter((r) => eqLoose(r.province, province) || (place && r.province === place.province));
  }
  if (postcode) {
    const pc = String(postcode).replace(/\s/g, '');
    rows = rows.filter((r) => r.postcode && r.postcode.startsWith(pc));
  }
  let cityFallback = null;
  if (city) {
    const byCity = rows.filter((r) => eqLoose(r.city, city));
    if (byCity.length || hasGeo) rows = byCity.length ? byCity : rows;
    else {
      // Sin coincidencias exactas de municipio: usa la provincia homónima (p. ej. «Sevilla») si existe.
      const place = findPlace(city);
      if (place) {
        cityFallback = place;
        const inCapital = rows.filter((r) => r.province === place.province && (!r.city || eqLoose(r.city, place.capital)));
        rows = inCapital.length ? inCapital : rows.filter((r) => r.province === place.province);
      } else rows = byCity;
    }
  }

  let scored = rows.map((r) => ({ r, score: 1, d: null }));
  if (q && String(q).trim()) {
    const nq = normalize(q);
    const isPc = /^\d{2,5}$/.test(nq);
    scored = scored.map(({ r }) => {
      let score = 0;
      if (isPc) score = r.postcode && r.postcode.startsWith(nq) ? 1 : 0;
      else if (r.search_text && r.search_text.includes(nq)) score = 1;
      else {
        score = Math.max(fuzzyScore(nq, r.name), fuzzyScore(nq, r.city || '') * 0.95, fuzzyScore(nq, r.province || '') * 0.9,
          fuzzyScore(nq, r.brand || '') * 0.9, fuzzyScore(nq, r.search_text || '') * 0.85);
      }
      return { r, score, d: null };
    }).filter((x) => x.score >= 0.7);
  }
  if (hasGeo) {
    scored = scored.map((x) => ({ ...x, d: haversineKm(la, lo, x.r.lat, x.r.lon) }));
    // Si hay ciudad/consulta explícita no se recorta por radio (el texto manda); si no, se filtra por radio.
    if (!city && !q) scored = scored.filter((x) => x.d <= rad);
    else if (city && !rows.some((r) => eqLoose(r.city, city))) scored = scored.filter((x) => x.d <= rad);
    scored.sort((a, b) => a.d - b.d || b.score - a.score);
  } else if (cityFallback) {
    scored = scored.map((x) => ({ ...x, d: haversineKm(cityFallback.lat, cityFallback.lon, x.r.lat, x.r.lon) }));
    scored.sort((a, b) => b.score - a.score || a.d - b.d);
    scored = scored.map((x) => ({ ...x, d: null }));
  } else {
    scored.sort((a, b) => b.score - a.score || a.r.name.localeCompare(b.r.name, 'es'));
  }
  return { total: scored.length, results: scored.slice(0, limit).map((x) => toCinema(x.r, x.d)) };
}

// ── Sincronización ──
const OVERPASS_QUERY = '[out:json][timeout:120];area["ISO3166-1"="ES"][admin_level=2]->.es;(nwr["amenity"="cinema"](area.es););out center tags;';

async function fetchOverpass() {
  const urls = [...new Set([...config.overpassUrls, ...EXTRA_OVERPASS])];
  const errors = [];
  for (const url of urls) {
    try {
      const data = await fetchJson(url, {
        method: 'POST', body: new URLSearchParams({ data: OVERPASS_QUERY }).toString(),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeoutMs: 180000, retries: 1,
      });
      if (!data || !Array.isArray(data.elements)) throw new Error('respuesta Overpass sin elementos');
      return { url, elements: data.elements };
    } catch (err) {
      errors.push(`${new URL(url).host}: ${err.message}`);
    }
  }
  throw new Error(`Overpass no disponible (${errors.join(' | ')})`);
}

const clean = (v) => (v == null ? null : String(v).trim() || null);
const firstUrl = (v) => {
  const s = clean(v);
  if (!s) return null;
  const u = s.split(/[;\s]+/)[0];
  return /^https?:\/\//i.test(u) ? u : `https://${u}`;
};
function commonsUrl(file) {
  const f = clean(file);
  if (!f) return null;
  if (/^https?:\/\//i.test(f) && !/commons\.wikimedia\.org/.test(f)) return f;
  const name = decodeURIComponent(f.replace(/^.*Special:FilePath\//, '').replace(/^File:/i, '').replace(/^Category:.*/i, ''));
  if (!name) return null;
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(name.replace(/ /g, '_'))}?width=640`;
}

function mapOsm(el, now) {
  const t = el.tags || {};
  const name = clean(t.name || t['name:es']);
  if (!name) return null;
  const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const screens = parseInt(t.screen || t.screens, 10);
  return {
    id: `osm:${el.type}:${el.id}`, name, brand: clean(t.brand), operator: clean(t.operator),
    street: clean(t['addr:street']), housenumber: clean(t['addr:housenumber']), postcode: clean(t['addr:postcode']),
    city: clean(t['addr:city']), lat, lon,
    website: firstUrl(t.website || t['contact:website'] || t.url), phone: clean(t.phone || t['contact:phone']),
    screens: Number.isFinite(screens) ? screens : null, wheelchair: clean(t.wheelchair),
    image: t.wikimedia_commons && /^File:/i.test(t.wikimedia_commons) ? commonsUrl(t.wikimedia_commons) : (t.image ? (/commons|^File:/i.test(t.image) ? commonsUrl(t.image) : firstUrl(t.image)) : null),
    source: 'OpenStreetMap', source_url: `https://www.openstreetmap.org/${el.type}/${el.id}`, updated_at: now,
    _wikidata: clean(t.wikidata),
  };
}

const WIKIDATA_QUERY = `
SELECT ?item ?itemLabel ?coord ?locLabel ?website ?image WHERE {
  ?item wdt:P31/wdt:P279* wd:Q41253 ; wdt:P17 wd:Q29 ; wdt:P625 ?coord .
  FILTER NOT EXISTS { ?item wdt:P576 ?dissolved . }
  FILTER NOT EXISTS { ?item wdt:P3999 ?closed . }
  FILTER NOT EXISTS { ?item wdt:P5817 ?state . VALUES ?state { wd:Q11639308 wd:Q56556915 wd:Q30108381 wd:Q55570340 } }
  OPTIONAL { ?item wdt:P131 ?loc . }
  OPTIONAL { ?item wdt:P856 ?website . }
  OPTIONAL { ?item wdt:P18 ?image . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "es,ca,gl,eu,en". }
}`;

// Wikidata incluye muchos edificios históricos: se excluyen los que por su nombre son antiguos cines o inmuebles.
export const isFormerCinemaName = (name) => /^(antiguo|antigua|antic|antiga|old|former)\b|\bantiguo cine\b|\bruinas?\b|desaparecid|^(edificio|viviendas|conjunto de|bingo|centro comercial)\b/i.test(String(name || '').trim());

async function fetchWikidata(now) {
  const url = `${WIKIDATA_SPARQL}?query=${encodeURIComponent(WIKIDATA_QUERY)}`;
  const data = await fetchJson(url, { headers: { Accept: 'application/sparql-results+json', 'User-Agent': config.userAgent }, timeoutMs: 90000, retries: 1 });
  const byId = new Map();
  for (const b of data?.results?.bindings || []) {
    const qid = b.item?.value?.split('/').pop();
    const name = clean(b.itemLabel?.value);
    if (!qid || !name || /^Q\d+$/.test(name)) continue; // sin etiqueta legible → se descarta
    if (isFormerCinemaName(name)) continue; // edificios de antiguos cines (no son salas en funcionamiento)
    const m = /Point\(([-\d.eE]+) ([-\d.eE]+)\)/.exec(b.coord?.value || '');
    if (!m) continue;
    const lon = Number(m[1]), lat = Number(m[2]);
    // Solo territorio español (península, Baleares, Canarias, Ceuta y Melilla)
    if (!(lat > 27 && lat < 44.5 && lon > -18.5 && lon < 4.6)) continue;
    const prev = byId.get(qid);
    const loc = clean(b.locLabel?.value);
    const rec = prev || {
      id: `wd:${qid}`, name, brand: null, operator: null, street: null, housenumber: null, postcode: null,
      city: loc && !/^Q\d+$/.test(loc) ? loc : null, lat, lon, website: null, phone: null, screens: null, wheelchair: null, image: null,
      source: 'Wikidata', source_url: `https://www.wikidata.org/wiki/${qid}`, updated_at: now, _qid: qid,
    };
    if (!rec.website && b.website?.value) rec.website = firstUrl(b.website.value);
    if (!rec.image && b.image?.value) rec.image = commonsUrl(b.image.value);
    byId.set(qid, rec);
  }
  return [...byId.values()];
}

function mergeSources(osm, wd) {
  // 1) duplicados internos de OSM (mismo nombre normalizado a < 150 m: nodo + polígono)
  const out = [];
  const near = (a, b) => haversineKm(a.lat, a.lon, b.lat, b.lon) <= 0.15;
  for (const c of osm) {
    const dup = out.find((o) => normalize(o.name) === normalize(c.name) && near(o, c));
    if (dup) { for (const k of Object.keys(c)) if (dup[k] == null && c[k] != null) dup[k] = c[k]; continue; }
    out.push({ ...c });
  }
  // 2) Wikidata: fusiona con OSM (por etiqueta wikidata o mismo nombre < 150 m); si no, se añade.
  let merged = 0, added = 0;
  for (const w of wd) {
    const target = out.find((o) => o._wikidata && o._wikidata === w._qid)
      || out.find((o) => normalize(o.name) === normalize(w.name) && near(o, w));
    if (target) {
      merged++;
      if (!target.website && w.website) target.website = w.website;
      if (!target.image && w.image) target.image = w.image;
      if (!target.city && w.city) target.city = w.city;
    } else { out.push({ ...w }); added++; }
  }
  return { list: out, merged, added };
}

function finalize(c) {
  const byPc = provinceFromPostcode(c.postcode);
  const p = byPc || nearestProvince(c.lat, c.lon);
  const { _wikidata, _qid, ...rest } = c;
  return { ...rest, province: p?.province || null, region: p?.region || null };
}

/** Sincroniza cines reales: Overpass (OSM) + Wikidata. Lanza error si ninguna fuente responde. */
export async function syncCinemas({ writeSeed = false } = {}) {
  const now = new Date().toISOString();
  let osm = [], osmUrl = null, osmError = null, wd = [], wdError = null;
  try {
    const r = await fetchOverpass();
    osmUrl = r.url;
    osm = r.elements.map((el) => mapOsm(el, now)).filter(Boolean);
  } catch (err) { osmError = err.message; }
  try { wd = await fetchWikidata(now); } catch (err) { wdError = err.message; }

  if (!osm.length && !wd.length) throw new Error(`Sin datos de cines: ${osmError || 'OSM vacío'} / ${wdError || 'Wikidata vacío'}`);
  // Si OSM falla pero ya tenemos datos OSM guardados, no degradamos la tabla con un conjunto más pobre.
  if (!osm.length && allRows().some((r) => r.source === 'OpenStreetMap')) {
    return { items: 0, details: { skipped: true, reason: 'Overpass no disponible; se conservan los datos OSM existentes', osmError, wdError } };
  }
  const { list, merged, added } = mergeSources(osm, wd);
  const cinemas = list.map(finalize).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const source = osm.length ? (wd.length ? 'OpenStreetMap + Wikidata' : 'OpenStreetMap') : 'Wikidata';
  replaceAll(cinemas, { updatedAt: now, source });
  const details = { source, osm: osm.length, osmUrl, osmError, wikidata: wd.length, wdError, mergedFromWikidata: merged, addedFromWikidata: added, total: cinemas.length };
  if (writeSeed) {
    fs.mkdirSync(path.dirname(SEED_PATH), { recursive: true });
    fs.writeFileSync(SEED_PATH, JSON.stringify({ source, generatedAt: now, count: cinemas.length, notes: details, cinemas }, null, 0));
  }
  return { items: cinemas.length, details };
}
