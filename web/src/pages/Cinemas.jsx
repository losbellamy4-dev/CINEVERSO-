import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import { api } from '../lib/api.js';
import { fmtRuntime, prefersReducedMotion } from '../lib/format.js';
import { EmptyState, ErrorState, Skeleton } from '../components/Feedback.jsx';
import UpdatedAt from '../components/UpdatedAt.jsx';
import '../styles/pages/cinemas.css';

// 17 comunidades autónomas + 2 ciudades autónomas (mismos nombres que el backend)
const REGIONS = ['Andalucía', 'Aragón', 'Principado de Asturias', 'Illes Balears', 'Canarias', 'Cantabria', 'Castilla y León', 'Castilla-La Mancha', 'Cataluña', 'Comunitat Valenciana', 'Extremadura', 'Galicia', 'Comunidad de Madrid', 'Región de Murcia', 'Comunidad Foral de Navarra', 'País Vasco', 'La Rioja', 'Ceuta', 'Melilla'];
const PENINSULA = [[35.2, -9.6], [43.9, 4.4]];
const CANARIAS = [[27.6, -18.2], [29.5, -13.3]];
const MAX_BOUNDS = [[23.5, -25], [47.5, 10]];
const AREA_LIMIT = 80;
const PAGE = 120;
const WHEELCHAIR = { yes: 'Accesible en silla de ruedas', limited: 'Accesibilidad limitada', no: 'No accesible en silla de ruedas' };

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtKm = (km) => (km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(km < 10 ? 1 : 0)} km`);
const tzFor = (c) => (c?.region === 'Canarias' || c?.province === 'Las Palmas' || c?.province === 'Santa Cruz de Tenerife' ? 'Atlantic/Canary' : 'Europe/Madrid');
const fmtTime = (iso, tz) => { try { return new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: tz }); } catch { return '—'; } };
const httpUrl = (u) => (u && /^https?:\/\//i.test(u) ? u : u ? `https://${u}` : null);

function useMedia(query) {
  const [m, setM] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return m;
}

const PIN_SVG = '<svg viewBox="0 0 30 40" width="30" height="40" aria-hidden="true"><path d="M15 1C7.3 1 1 7.2 1 14.9 1 25.4 15 39 15 39s14-13.6 14-24.1C29 7.2 22.7 1 15 1z" fill="currentColor" stroke="#07070c" stroke-width="1.5"/><circle cx="15" cy="15" r="6.2" fill="#07070c"/><circle cx="15" cy="15" r="2.6" fill="currentColor"/></svg>';
const pinIcon = (selected) => L.divIcon({ className: `cin-pin${selected ? ' is-selected' : ''}`, html: `<span class="cin-pin__pulse"></span>${PIN_SVG}`, iconSize: [30, 40], iconAnchor: [15, 39] });
const userIcon = L.divIcon({ className: 'cin-user', html: '<span></span>', iconSize: [22, 22], iconAnchor: [11, 11] });

function nextDays() {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + i);
    const label = i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : d.toLocaleDateString('es-ES', { weekday: 'short' }).replace('.', '');
    return { value: ymd(d), label, day: d.getDate(), month: d.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '') };
  });
}

/* ───────────── Cartelera ───────────── */
function Showtimes({ cinema, showtimes, loading, error, date, onDate, onRetry }) {
  const days = useMemo(nextDays, []);
  const tz = tzFor(cinema);
  const official = httpUrl(showtimes?.officialUrl || cinema?.website);
  return (
    <section className="cin-st" aria-labelledby="cin-st-title">
      <div className="cin-st__head">
        <h3 id="cin-st-title">Cartelera</h3>
        {showtimes?.verified && <UpdatedAt iso={showtimes.updatedAt} source={showtimes.provider || undefined} />}
      </div>
      <div className="cin-days" role="tablist" aria-label="Elige el día">
        {days.map((d) => (
          <button key={d.value} type="button" role="tab" aria-selected={date === d.value} className={`cin-day ${date === d.value ? 'is-active' : ''}`} onClick={() => onDate(d.value)}>
            <span className="cin-day__label">{d.label}</span>
            <span className="cin-day__num">{d.day}</span>
            <span className="cin-day__month">{d.month}</span>
          </button>
        ))}
      </div>
      {loading ? (
        <div className="cin-st__loading"><Skeleton h={88} radius={14} /><Skeleton h={88} radius={14} /></div>
      ) : error ? (
        <ErrorState error={error} onRetry={onRetry} compact />
      ) : !showtimes ? null : !showtimes.verified ? (
        <div className="cin-unverified" role="note">
          <div className="cin-unverified__icon" aria-hidden="true">🕒</div>
          <div>
            <strong>Horarios no verificados</strong>
            <p>{showtimes.reason || 'No disponemos de una fuente verificada de sesiones para este cine.'}</p>
            <p className="cin-unverified__small">CineVerso no muestra horarios que no pueda comprobar. Consulta la cartelera actualizada en la web oficial del cine.</p>
            {official && <a className="btn btn-primary btn-sm" href={official} target="_blank" rel="noopener noreferrer">Ver cartelera en la web oficial ↗</a>}
          </div>
        </div>
      ) : !(showtimes.films || []).length ? (
        <EmptyState icon="🎞️" title="Sin sesiones publicadas" text="La fuente de sesiones no tiene funciones para este día." />
      ) : (
        <ul className="cin-films">
          {showtimes.films.map((f, i) => (
            <li key={`${f.title}-${i}`} className="cin-film">
              <div className="cin-film__poster">{f.poster ? <img src={f.poster} alt={`Póster de ${f.title}`} loading="lazy" decoding="async" /> : <span aria-hidden="true">🎬</span>}</div>
              <div className="cin-film__body">
                <h4>{f.tmdbId ? <Link to={`/pelicula/${f.tmdbId}`}>{f.title}</Link> : f.title}</h4>
                <p className="cin-film__meta">
                  {[fmtRuntime(f.runtime), f.ageRating ? `Edad: ${f.ageRating}` : null].filter(Boolean).join(' · ')}
                </p>
                {f.overview && <p className="cin-film__ov">{f.overview}</p>}
                <div className="cin-times">
                  {(f.sessions || []).map((s, j) => {
                    const inner = <><strong>{fmtTime(s.start, tz)}</strong>{(s.language || s.format) && <small>{[s.language, s.format].filter(Boolean).join(' · ')}</small>}</>;
                    return s.bookingUrl
                      ? <a key={j} className="cin-time is-link" href={s.bookingUrl} target="_blank" rel="noopener noreferrer" title="Comprar entradas (web externa)">{inner}</a>
                      : <span key={j} className="cin-time">{inner}</span>;
                  })}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ───────────── Ficha del cine ───────────── */
function CinemaDetail({ cinema, loading, error, onBack, onRetry, stProps }) {
  if (!cinema && loading) return <div className="cin-detail"><Skeleton h={28} w="70%" /><Skeleton h={16} w="50%" /><Skeleton h={180} radius={16} /></div>;
  if (!cinema && error) return <div className="cin-detail"><button type="button" className="cin-back" onClick={onBack}>← Volver</button><ErrorState error={error} onRetry={onRetry} compact /></div>;
  if (!cinema) return null;
  const c = cinema;
  const web = httpUrl(c.website);
  const brand = [c.brand, c.operator && c.operator !== c.brand ? c.operator : null].filter(Boolean).join(' · ');
  const where = [c.city, c.province, c.region].filter((v, i, a) => v && a.indexOf(v) === i).join(', ');
  return (
    <article className="cin-detail" aria-labelledby="cin-detail-title">
      <button type="button" className="cin-back" onClick={onBack}>← Volver a la lista</button>
      {c.image && <div className="cin-detail__img"><img src={c.image} alt={`Imagen de ${c.name}`} loading="lazy" decoding="async" /></div>}
      <p className="eyebrow">{brand || 'Cine'}</p>
      <h2 id="cin-detail-title" className="cin-detail__title display">{c.name}</h2>
      {c.distanceKm != null && <p className="cin-detail__dist">A {fmtKm(c.distanceKm)} de ti</p>}
      <dl className="cin-facts">
        <div><dt>Dirección</dt><dd>{c.address || 'No disponible en la fuente'}</dd></div>
        {where && <div><dt>Localidad</dt><dd>{where}</dd></div>}
        {c.phone && <div><dt>Teléfono</dt><dd><a href={`tel:${c.phone.replace(/\s/g, '')}`}>{c.phone}</a></dd></div>}
        {c.screens != null && <div><dt>Salas</dt><dd>{c.screens}</dd></div>}
        {c.wheelchair && <div><dt>Accesibilidad</dt><dd>{WHEELCHAIR[c.wheelchair] || c.wheelchair}</dd></div>}
      </dl>
      <div className="cin-detail__actions">
        {web && <a className="btn btn-primary btn-sm" href={web} target="_blank" rel="noopener noreferrer">Web oficial ↗</a>}
        <a className="btn btn-ghost btn-sm" href={`https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lon}`} target="_blank" rel="noopener noreferrer">Cómo llegar ↗</a>
        <a className="btn btn-ghost btn-sm" href={`https://www.openstreetmap.org/directions?to=${c.lat}%2C${c.lon}`} target="_blank" rel="noopener noreferrer">Ruta en OpenStreetMap ↗</a>
      </div>
      <p className="cin-source">
        Fuente: {c.sourceUrl ? <a href={c.sourceUrl} target="_blank" rel="noopener noreferrer">{c.source || 'ver registro'}</a> : (c.source || 'desconocida')}
        {' · '}<UpdatedAt iso={c.updatedAt} />
      </p>
      {loading ? <div className="cin-st__loading"><Skeleton h={120} radius={14} /></div> : <Showtimes cinema={c} {...stProps} />}
    </article>
  );
}

/* ───────────── Página ───────────── */
export default function Cinemas() {
  const isMobile = useMedia('(max-width: 860px)');
  const [params, setParams] = useSearchParams();
  const mapEl = useRef(null);
  const mapRef = useRef(null);
  const clusterRef = useRef(null);
  const markersRef = useRef(new Map());
  const selMarkerRef = useRef(null);
  const userMarkerRef = useRef(null);
  const allRef = useRef([]);
  const seqRef = useRef(0);
  const lastWritten = useRef(null);
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const isMobileRef = useRef(isMobile);
  isMobileRef.current = isMobile;

  const [meta, setMeta] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [regions, setRegions] = useState([]);
  const [mode, setMode] = useState('area');
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const [areaList, setAreaList] = useState([]);
  const [areaTotal, setAreaTotal] = useState(0);
  const [list, setList] = useState([]);
  const [listTitle, setListTitle] = useState('');
  const [listNote, setListNote] = useState(null);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState(null);
  const [visible, setVisible] = useState(PAGE);
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState('');
  const [province, setProvince] = useState('');
  const [consent, setConsent] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(null);
  const [date, setDate] = useState(ymd(new Date()));
  const [showtimes, setShowtimes] = useState(null);
  const [stLoading, setStLoading] = useState(false);
  const [stError, setStError] = useState(null);
  const [snap, setSnap] = useState('peek');
  const sheetRef = useRef(null);
  const wrapRef = useRef(null);

  useEffect(() => { document.title = 'Cines en España · CineVerso'; }, []);

  /* ── URL ── */
  const writeParams = useCallback((patch) => {
    const next = new URLSearchParams(paramsRef.current);
    Object.entries(patch).forEach(([k, v]) => { if (v === null || v === undefined || v === '') next.delete(k); else next.set(k, String(v)); });
    const s = next.toString();
    if (s === paramsRef.current.toString()) return;
    lastWritten.current = s;
    setParams(next, { replace: true });
  }, [setParams]);

  /* ── Hoja inferior (móvil) ── */
  const sheetHeights = useCallback(() => {
    const H = wrapRef.current?.clientHeight || window.innerHeight;
    return { H, peek: 168, half: Math.round(H * 0.55), full: H - 8 };
  }, []);
  const sheetOffset = useCallback((s) => { const h = sheetHeights(); return Math.max(0, h.H - h[s]); }, [sheetHeights]);
  const visibleSheetPx = useCallback(() => (isMobileRef.current ? sheetHeights()[snap === 'full' ? 'half' : snap] : 0), [sheetHeights, snap]);

  /* ── Mapa ── */
  const flyTo = useCallback((lat, lon, zoom = 15) => {
    const map = mapRef.current;
    if (!map) return;
    let target = L.latLng(lat, lon);
    if (isMobileRef.current) {
      const off = sheetHeights().half / 2;
      target = map.unproject(map.project(target, zoom).add([0, off]), zoom);
    }
    map.flyTo(target, zoom, { duration: prefersReducedMotion() ? 0 : 0.9 });
  }, [sheetHeights]);

  const fitTo = useCallback((items) => {
    const map = mapRef.current;
    if (!map || !items.length) return;
    if (items.length === 1) { flyTo(items[0].lat, items[0].lon, 15); return; }
    const b = L.latLngBounds(items.map((c) => [c.lat, c.lon]));
    map.flyToBounds(b, { maxZoom: 14, paddingTopLeft: [40, 40], paddingBottomRight: [40, isMobileRef.current ? sheetHeights().half + 20 : 40], duration: prefersReducedMotion() ? 0 : 0.9 });
  }, [flyTo, sheetHeights]);

  const computeArea = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const b = map.getBounds();
    const c = map.getCenter();
    const inView = allRef.current.filter((x) => b.contains([x.lat, x.lon]));
    setAreaTotal(inView.length);
    setAreaList(inView.map((x) => ({ x, d: c.distanceTo([x.lat, x.lon]) })).sort((a, z) => a.d - z.d).slice(0, AREA_LIMIT).map((o) => o.x));
  }, []);

  const selectCinema = useCallback((c, { fly = true, write = true } = {}) => {
    if (!c?.id) return;
    const seq = ++seqRef.current;
    setSelectedId(c.id);
    setDetail(c.lat != null ? c : null);
    setDetailError(null);
    setDetailLoading(true);
    setShowtimes(null); setStError(null);
    if (write) writeParams({ cinema: c.id });
    if (fly && c.lat != null) flyTo(c.lat, c.lon, Math.max(15, mapRef.current?.getZoom() || 15));
    if (isMobileRef.current) setSnap((s) => (s === 'peek' ? 'half' : s));
    api.cinema(c.id).then((full) => {
      if (seq !== seqRef.current) return;
      setDetail((prev) => ({ ...full, distanceKm: full.distanceKm ?? prev?.distanceKm }));
      setShowtimes(full.showtimes || null);
      setDate(full.showtimes?.date || ymd(new Date()));
      if (fly && c.lat == null) flyTo(full.lat, full.lon, 15);
    }).catch((e) => { if (seq === seqRef.current) setDetailError(e); })
      .finally(() => { if (seq === seqRef.current) setDetailLoading(false); });
  }, [flyTo, writeParams]);
  const selectRef = useRef(selectCinema);
  selectRef.current = selectCinema;

  // Inicializa Leaflet
  useEffect(() => {
    const mobile = isMobileRef.current;
    const map = L.map(mapEl.current, { zoomControl: false, attributionControl: false, minZoom: 4, maxZoom: 19, maxBounds: MAX_BOUNDS, maxBoundsViscosity: 0.8, worldCopyJump: false, tap: true });
    L.control.attribution({ position: mobile ? 'topright' : 'bottomright', prefix: '<a href="https://leafletjs.com" target="_blank" rel="noopener noreferrer">Leaflet</a>' }).addTo(map);
    if (!mobile) L.control.zoom({ position: 'topright', zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(map);
    // Teselas estándar de OpenStreetMap (sin clave). El tono oscuro se aplica con un filtro CSS (.cin-tiles-dark).
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
      maxZoom: 19, className: 'cin-tiles-dark',
    }).addTo(map);
    map.fitBounds(PENINSULA, { padding: [10, 10] });
    const cluster = L.markerClusterGroup({
      showCoverageOnHover: false, spiderfyOnMaxZoom: true, maxClusterRadius: 52, disableClusteringAtZoom: 15, chunkedLoading: true,
      iconCreateFunction: (cl) => {
        const n = cl.getChildCount();
        const size = n < 10 ? 'sm' : n < 50 ? 'md' : 'lg';
        const px = size === 'sm' ? 38 : size === 'md' ? 46 : 56;
        return L.divIcon({ html: `<span>${n}</span>`, className: `cin-cluster cin-cluster--${size}`, iconSize: L.point(px, px) });
      },
    });
    map.addLayer(cluster);
    mapRef.current = map;
    clusterRef.current = cluster;
    map.on('moveend', () => { if (modeRef.current === 'area') computeArea(); });
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(mapEl.current);
    return () => { ro.disconnect(); map.remove(); mapRef.current = null; clusterRef.current = null; markersRef.current = new Map(); };
  }, [computeArea]);

  // Datos: todos los cines + comunidades
  const loadAll = useCallback(() => {
    setLoadError(null);
    api.cinemas({ limit: 2000 }).then((res) => {
      const results = (res.results || []).filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lon));
      allRef.current = results;
      setMeta({ count: res.count, total: res.total, updatedAt: res.updatedAt, source: res.source, stale: res.stale });
      const cluster = clusterRef.current;
      if (cluster) {
        cluster.clearLayers();
        const markers = new Map();
        const layers = results.map((c) => {
          const m = L.marker([c.lat, c.lon], { icon: pinIcon(false), title: c.name, alt: c.name, riseOnHover: true, keyboard: false });
          m.on('click', () => selectRef.current(c, { fly: false }));
          markers.set(c.id, m);
          return m;
        });
        markersRef.current = markers;
        cluster.addLayers(layers);
      }
      computeArea();
    }).catch(setLoadError);
    api.regions().then((r) => setRegions(Array.isArray(r) ? r : [])).catch(() => setRegions([]));
  }, [computeArea]);
  useEffect(() => { loadAll(); }, [loadAll]);

  // Resalta el marcador seleccionado
  useEffect(() => {
    if (selMarkerRef.current) { selMarkerRef.current.setIcon(pinIcon(false)); selMarkerRef.current.setZIndexOffset(0); selMarkerRef.current = null; }
    const m = selectedId ? markersRef.current.get(selectedId) : null;
    if (m) { m.setIcon(pinIcon(true)); m.setZIndexOffset(1000); selMarkerRef.current = m; }
  }, [selectedId, meta]);

  /* ── Acciones de búsqueda ── */
  const runSearch = useCallback(async (text, { asCity = false, lat, lon, write = true } = {}) => {
    const term = String(text || '').trim();
    if (!term) return;
    const seq = ++seqRef.current;
    setMode('search'); setListLoading(true); setListError(null); setListNote(null); setList([]); setVisible(PAGE);
    setQuery(term); setRegion(''); setProvince('');
    setSelectedId(null); setDetail(null);
    if (write) writeParams({ q: asCity ? null : term, city: asCity ? term : null, lat: null, lon: null, cinema: null });
    const hasGeo = Number.isFinite(lat) && Number.isFinite(lon);
    try {
      const res = await api.cinemas(asCity ? { city: term, lat: hasGeo ? lat : undefined, lon: hasGeo ? lon : undefined, radius: hasGeo ? 25 : undefined, limit: 300 } : { q: term, limit: 300 });
      if (seq !== seqRef.current) return;
      let results = res.results || [];
      let title = `Resultados para «${term}»`;
      if (!results.length) {
        let g = hasGeo ? { lat, lon, displayName: term } : null;
        if (!g) { try { g = await api.geocode(term); } catch { g = null; } }
        if (seq !== seqRef.current) return;
        if (g && Number.isFinite(Number(g.lat))) {
          const near = await api.cinemas({ lat: g.lat, lon: g.lon, radius: 25, limit: 300 });
          if (seq !== seqRef.current) return;
          results = (near.results || []).sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
          title = `Cerca de ${g.city || term}`;
          setListNote(results.length
            ? `Ningún cine coincide por nombre o dirección con «${term}». Mostramos los cines a menos de 25 km de ${g.displayName || term}.`
            : `No hay cines registrados a menos de 25 km de ${g.displayName || term}.`);
          if (!results.length) flyTo(Number(g.lat), Number(g.lon), 11);
        }
      }
      setList(results);
      setListTitle(title);
      if (results.length) fitTo(results);
    } catch (e) {
      if (seq === seqRef.current) setListError(e);
    } finally {
      if (seq === seqRef.current) setListLoading(false);
    }
  }, [writeParams, fitTo, flyTo]);

  const runNear = useCallback(async (lat, lon, { isUser = false } = {}) => {
    const seq = ++seqRef.current;
    setMode('near'); setListLoading(true); setListError(null); setListNote(null); setList([]); setVisible(PAGE);
    setRegion(''); setProvince(''); setSelectedId(null); setDetail(null);
    const map = mapRef.current;
    if (map) {
      if (userMarkerRef.current) { map.removeLayer(userMarkerRef.current); userMarkerRef.current = null; }
      if (isUser) userMarkerRef.current = L.marker([lat, lon], { icon: userIcon, interactive: false, keyboard: false, zIndexOffset: 2000 }).addTo(map);
    }
    try {
      const res = await api.cinemas({ lat, lon, radius: 25, limit: 300 });
      if (seq !== seqRef.current) return;
      const results = (res.results || []).sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
      setList(results);
      setListTitle(isUser ? 'Cines cerca de ti' : 'Cines en esta zona');
      setListNote(results.length ? `${results.length} cines a menos de 25 km, ordenados por distancia.` : 'No hay cines registrados a menos de 25 km de este punto.');
      if (results.length) fitTo([{ lat, lon }, ...results.slice(0, 8)]); else flyTo(lat, lon, 11);
    } catch (e) { if (seq === seqRef.current) setListError(e); }
    finally { if (seq === seqRef.current) setListLoading(false); }
  }, [fitTo, flyTo]);

  const locate = () => {
    setConsent(false); setGeoError(null);
    if (!('geolocation' in navigator)) { setGeoError('Tu navegador no permite obtener la ubicación.'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setLocating(false); setQuery(''); writeParams({ q: null, city: null, lat: null, lon: null, cinema: null }); runNear(pos.coords.latitude, pos.coords.longitude, { isUser: true }); },
      (err) => {
        setLocating(false);
        setGeoError(err.code === 1 ? 'Has denegado el permiso de ubicación. Puedes buscar por ciudad, provincia o código postal.' : err.code === 3 ? 'La ubicación tardó demasiado. Inténtalo de nuevo.' : 'No se pudo obtener tu ubicación.');
      },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 },
    );
  };

  const loadRegion = useCallback(async (r, p) => {
    const seq = ++seqRef.current;
    setMode('region'); setListLoading(true); setListError(null); setListNote(null); setList([]); setVisible(PAGE);
    setSelectedId(null); setDetail(null); setQuery('');
    writeParams({ q: null, city: null, lat: null, lon: null, cinema: null });
    try {
      const res = await api.cinemas(p ? { province: p, limit: 2000 } : { region: r, limit: 2000 });
      if (seq !== seqRef.current) return;
      const results = (res.results || []).sort((a, b) => (a.city || '').localeCompare(b.city || '', 'es') || a.name.localeCompare(b.name, 'es'));
      setList(results);
      setListTitle(p ? `Cines en ${p}` : `Cines en ${r}`);
      if (!results.length) setListNote(`No tenemos cines registrados en ${p || r} en el conjunto de datos actual.`);
      if (results.length) fitTo(results);
    } catch (e) { if (seq === seqRef.current) setListError(e); }
    finally { if (seq === seqRef.current) setListLoading(false); }
  }, [fitTo, writeParams]);

  const onRegion = (r) => { setRegion(r); setProvince(''); if (r) loadRegion(r, ''); else backToArea(); };
  const onProvince = (p) => { setProvince(p); loadRegion(region, p); };

  const backToArea = () => {
    ++seqRef.current;
    setMode('area'); setQuery(''); setRegion(''); setProvince(''); setListNote(null); setListError(null); setListLoading(false);
    setSelectedId(null); setDetail(null);
    writeParams({ q: null, city: null, lat: null, lon: null, cinema: null });
    computeArea();
  };

  const closeDetail = () => {
    ++seqRef.current;
    setSelectedId(null); setDetail(null); setDetailLoading(false);
    writeParams({ cinema: null });
  };

  const changeDate = (d) => {
    if (!detail?.id) return;
    setDate(d); setStLoading(true); setStError(null);
    const id = detail.id;
    api.showtimes(id, d).then((st) => { if (selectedIdRef.current === id) setShowtimes(st); })
      .catch((e) => { if (selectedIdRef.current === id) setStError(e); })
      .finally(() => setStLoading(false));
  };
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;

  // Aplica parámetros de la URL (al cargar y cuando CineVerso AI navega a /cines?…)
  useEffect(() => {
    const s = params.toString();
    if (s === lastWritten.current) return;
    lastWritten.current = s;
    const city = params.get('city');
    const q = params.get('q');
    const cinema = params.get('cinema');
    const lat = params.get('lat') !== null ? parseFloat(params.get('lat')) : NaN;
    const lon = params.get('lon') !== null ? parseFloat(params.get('lon')) : NaN;
    if (city || q) runSearch(city || q, { asCity: Boolean(city), lat, lon, write: false });
    else if (Number.isFinite(lat) && Number.isFinite(lon)) runNear(lat, lon);
    if (cinema) {
      const known = allRef.current.find((c) => c.id === cinema);
      setTimeout(() => selectRef.current(known || { id: cinema }, { write: false }), city || q ? 350 : 0);
    }
  }, [params, runSearch, runNear]);

  useEffect(() => {
    if (!selectedId) return undefined;
    const onKey = (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.gs-overlay')) closeDetail(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /* ── Arrastre de la hoja inferior ── */
  const drag = useRef(null);
  const onDragStart = (e) => {
    if (!isMobile || !sheetRef.current) return;
    drag.current = { y0: e.clientY, off0: sheetOffset(snap), t0: performance.now(), moved: false };
    sheetRef.current.classList.add('is-dragging');
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onDragMove = (e) => {
    const d = drag.current;
    if (!d || !sheetRef.current) return;
    const dy = e.clientY - d.y0;
    if (Math.abs(dy) > 4) d.moved = true;
    const off = Math.min(sheetOffset('peek'), Math.max(sheetOffset('full'), d.off0 + dy));
    d.off = off;
    sheetRef.current.style.transform = `translateY(${off}px)`;
  };
  const onDragEnd = (e) => {
    const d = drag.current;
    drag.current = null;
    if (!d || !sheetRef.current) return;
    sheetRef.current.classList.remove('is-dragging');
    let target = snap;
    if (!d.moved) target = snap === 'peek' ? 'half' : snap === 'half' ? 'full' : 'half';
    else {
      const v = (e.clientY - d.y0) / Math.max(1, performance.now() - d.t0); // px/ms (+ hacia abajo)
      const order = ['full', 'half', 'peek'];
      if (Math.abs(v) > 0.6) {
        const i = order.indexOf(snap);
        target = order[Math.max(0, Math.min(2, i + (v > 0 ? 1 : -1)))];
      } else {
        const off = d.off ?? d.off0;
        target = order.reduce((best, s) => (Math.abs(sheetOffset(s) - off) < Math.abs(sheetOffset(best) - off) ? s : best), 'half');
      }
    }
    sheetRef.current.style.transform = `translateY(${sheetOffset(target)}px)`;
    setSnap(target);
  };
  useEffect(() => {
    if (!isMobile || !sheetRef.current) return undefined;
    const apply = () => { if (sheetRef.current && !drag.current) sheetRef.current.style.transform = `translateY(${sheetOffset(snap)}px)`; };
    apply();
    window.addEventListener('resize', apply);
    return () => window.removeEventListener('resize', apply);
  }, [isMobile, snap, sheetOffset]);
  useEffect(() => { if (!isMobile && sheetRef.current) sheetRef.current.style.transform = ''; }, [isMobile]);

  /* ── Render ── */
  const regionOptions = useMemo(() => {
    const counts = new Map(regions.map((r) => [r.region, r]));
    const base = REGIONS.map((name) => ({ name, count: counts.get(name)?.count || 0, provinces: counts.get(name)?.provinces || [] }));
    const extra = regions.filter((r) => !REGIONS.includes(r.region)).map((r) => ({ name: r.region, count: r.count, provinces: r.provinces || [] }));
    return [...base, ...extra];
  }, [regions]);
  const provinceOptions = regionOptions.find((r) => r.name === region)?.provinces || [];
  const total = meta ? (meta.total ?? meta.count ?? allRef.current.length) : null;

  const shown = mode === 'area' ? areaList : list;
  const header = mode === 'area'
    ? (meta ? `${areaTotal} ${areaTotal === 1 ? 'cine' : 'cines'} en esta zona del mapa` : 'Cargando cines…')
    : listLoading ? 'Buscando…' : `${listTitle} · ${list.length}`;

  const onSubmit = (e) => { e.preventDefault(); if (query.trim()) runSearch(query); };

  return (
    <div className="cin-page" ref={wrapRef}>
      <div className="cin-map-wrap">
        <div ref={mapEl} className="cin-map" role="region" aria-label="Mapa de cines de España" />
        <div className="cin-map-tools">
          <button type="button" className="cin-map-btn" onClick={() => mapRef.current?.flyToBounds(PENINSULA, { duration: prefersReducedMotion() ? 0 : 0.8 })}>Península y Baleares</button>
          <button type="button" className="cin-map-btn" onClick={() => mapRef.current?.flyToBounds(CANARIAS, { duration: prefersReducedMotion() ? 0 : 0.8 })}>Canarias</button>
        </div>
      </div>

      <aside ref={sheetRef} className={`cin-panel ${isMobile ? 'is-sheet' : ''} is-${snap}`} aria-label="Lista y detalles de cines">
        <div className="cin-panel__top" onPointerDown={onDragStart} onPointerMove={onDragMove} onPointerUp={onDragEnd} onPointerCancel={onDragEnd}>
          {isMobile && <div className="cin-handle" aria-hidden="true"><span /></div>}
          <div className="cin-titlebar">
            <div>
              <p className="eyebrow">Mapa interactivo</p>
              <h1 className="cin-title display">Cines en España</h1>
            </div>
            <span className="cin-total" aria-live="polite">{total != null ? <><strong>{total.toLocaleString('es-ES')}</strong> cines</> : '…'}</span>
          </div>
          {isMobile && (
            <button type="button" className="cin-sheet-toggle" onClick={() => setSnap((s) => (s === 'full' ? 'peek' : s === 'peek' ? 'half' : 'full'))} aria-label={snap === 'full' ? 'Contraer panel' : 'Expandir panel'}>
              {snap === 'full' ? 'Ver mapa' : 'Ver lista'}
            </button>
          )}
        </div>

        <div className="cin-panel__controls">
          <form className="cin-search" onSubmit={onSubmit} role="search">
            <label htmlFor="cin-q" className="sr-only">Buscar cines por ciudad, provincia, código postal o nombre</label>
            <input id="cin-q" className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} onFocus={() => { if (isMobile && snap === 'peek') setSnap('half'); }} placeholder="Ciudad, provincia, código postal o nombre" enterKeyHint="search" autoComplete="off" />
            <button type="submit" className="btn btn-primary btn-sm" disabled={!query.trim()}>Buscar</button>
          </form>
          <div className="cin-filters">
            <label className="sr-only" htmlFor="cin-region">Comunidad autónoma</label>
            <select id="cin-region" className="select" value={region} onChange={(e) => onRegion(e.target.value)}>
              <option value="">Toda España{total != null ? ` (${total})` : ''}</option>
              {regionOptions.map((r) => <option key={r.name} value={r.name}>{r.name} ({r.count})</option>)}
            </select>
            {region && provinceOptions.length > 1 && (
              <>
                <label className="sr-only" htmlFor="cin-prov">Provincia</label>
                <select id="cin-prov" className="select" value={province} onChange={(e) => onProvince(e.target.value)}>
                  <option value="">Todas las provincias</option>
                  {provinceOptions.map((p) => <option key={p.province} value={p.province}>{p.province} ({p.count})</option>)}
                </select>
              </>
            )}
            <button type="button" className={`btn btn-ghost btn-sm cin-near ${mode === 'near' ? 'is-active' : ''}`} onClick={() => setConsent(true)} disabled={locating}>
              {locating ? 'Localizando…' : '◎ Cerca de mí'}
            </button>
          </div>
          {consent && (
            <div className="cin-consent" role="dialog" aria-label="Permiso de ubicación">
              <p><strong>¿Usar tu ubicación?</strong> Tu navegador te pedirá permiso. La ubicación se usa solo para esta búsqueda: se envía al servidor de CineVerso para calcular distancias y no la guardamos en tu navegador ni en la URL.</p>
              <div className="cin-consent__btns">
                <button type="button" className="btn btn-primary btn-sm" onClick={locate}>Permitir y buscar</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConsent(false)}>Cancelar</button>
              </div>
            </div>
          )}
          {geoError && <p className="cin-warn" role="alert">{geoError}</p>}
        </div>

        <div className="cin-panel__body">
          {selectedId ? (
            <CinemaDetail
              cinema={detail}
              loading={detailLoading}
              error={detailError}
              onBack={closeDetail}
              onRetry={() => selectCinema(detail || { id: selectedId }, { write: false })}
              stProps={{ showtimes, loading: stLoading, error: stError, date, onDate: changeDate, onRetry: () => changeDate(date) }}
            />
          ) : (
            <>
              <div className="cin-list-head">
                <h2 className="cin-list-title">{header}</h2>
                {mode !== 'area' && <button type="button" className="cin-linkbtn" onClick={backToArea}>Limpiar</button>}
              </div>
              {listNote && <p className="cin-note">{listNote}</p>}
              {loadError && mode === 'area' ? <ErrorState error={loadError} onRetry={loadAll} compact />
                : listError ? <ErrorState error={listError} onRetry={() => (mode === 'search' ? runSearch(query) : backToArea())} compact />
                : (listLoading || (!meta && mode === 'area')) ? (
                  <div className="cin-skel">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} h={64} radius={14} />)}</div>
                ) : !shown.length ? (
                  mode === 'area'
                    ? <EmptyState icon="🗺️" title="No hay cines en esta zona" text="Aleja el mapa, busca una ciudad o usa «Cerca de mí»." />
                    : !listNote && <EmptyState icon="🔍" title="Sin resultados" text={`No encontramos cines para «${query}». Prueba con otra ciudad, provincia o código postal.`} />
                ) : (
                  <ul className="cin-list">
                    {shown.slice(0, visible).map((c) => (
                      <li key={c.id}>
                        <button type="button" className="cin-item" onClick={() => selectCinema(c)}>
                          <span className="cin-item__pin" aria-hidden="true" />
                          <span className="cin-item__body">
                            <span className="cin-item__name">{c.name}</span>
                            <span className="cin-item__addr">{c.address || [c.city, c.province].filter(Boolean).join(', ') || 'Dirección no disponible'}</span>
                            <span className="cin-item__meta">
                              {[c.brand, c.city && c.address ? null : c.region, c.screens ? `${c.screens} salas` : null].filter(Boolean).join(' · ')}
                            </span>
                          </span>
                          {c.distanceKm != null && <span className="cin-item__dist">{fmtKm(c.distanceKm)}</span>}
                        </button>
                      </li>
                    ))}
                    {shown.length > visible && (
                      <li><button type="button" className="btn btn-ghost btn-sm cin-more" onClick={() => setVisible((v) => v + PAGE)}>Mostrar más ({shown.length - visible} restantes)</button></li>
                    )}
                    {mode === 'area' && areaTotal > AREA_LIMIT && <li className="cin-note">Mostrando los {AREA_LIMIT} más cercanos al centro del mapa. Acerca el mapa o busca para afinar.</li>}
                  </ul>
                )}
            </>
          )}

          <footer className="cin-dataset">
            {meta && <UpdatedAt iso={meta.updatedAt} stale={meta.stale} source={meta.source || undefined} />}
            {meta?.stale && <p className="cin-warn">Los datos de cines pueden estar desactualizados: la última sincronización con la fuente tiene más de dos semanas.</p>}
            <p className="cin-dataset__credits">Datos de cines: OpenStreetMap contributors (ODbL) y Wikidata (CC0). Mapa © OpenStreetMap contributors.</p>
          </footer>
        </div>
      </aside>
    </div>
  );
}
