import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { fmtRating } from '../lib/format.js';
import { CATEGORY_BY_SLUG } from '@shared/categories.js';
import '../styles/search.css';

const RECENT_KEY = 'cv_recent_searches';
const POPULAR = ['terror', 'ciencia-ficcion', 'comedia', 'animacion', 'accion', 'marvel', 'drama', 'anime'].map((s) => CATEGORY_BY_SLUG[s]).filter(Boolean);
const QUICK = [
  { label: 'Cines en España', to: '/cines', icon: '📍' },
  { label: 'Dónde ver', to: '/donde-ver', icon: '📺' },
  { label: 'Recomendador', to: '/recomendador', icon: '🎲' },
  { label: 'Mis favoritos', to: '/favoritos', icon: '♥' },
];
const readRecent = () => { try { const r = JSON.parse(localStorage.getItem(RECENT_KEY)); return Array.isArray(r) ? r : []; } catch { return []; } };
const DEPT = { Acting: 'Interpretación', Directing: 'Dirección', Writing: 'Guion', Production: 'Producción', Sound: 'Sonido', Camera: 'Fotografía', Editing: 'Montaje' };

export default function GlobalSearch() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState(readRecent);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const lastFocus = useRef(null);

  const openWith = useCallback((prefill = '') => {
    lastFocus.current = document.activeElement;
    setQ(prefill || '');
    setOpen(true);
    setActive(0);
  }, []);
  const close = useCallback(() => {
    setOpen(false);
    setTimeout(() => lastFocus.current?.focus?.({ preventScroll: true }), 30);
  }, []);

  // Atajos: Ctrl/Cmd+K, «/» y evento cv:search-open
  useEffect(() => {
    const onKey = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => { if (!o) { lastFocus.current = document.activeElement; setQ(''); } return !o; }); }
      else if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); openWith(''); }
    };
    const onEvt = (e) => openWith(e.detail?.q || '');
    window.addEventListener('keydown', onKey);
    window.addEventListener('cv:search-open', onEvt);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('cv:search-open', onEvt); };
  }, [openWith]);

  useEffect(() => { setOpen(false); }, [pathname, search]);

  useEffect(() => {
    if (!open) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    setTimeout(() => inputRef.current?.focus(), 20);
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  // Búsqueda con debounce + cancelación
  useEffect(() => {
    if (!open) return undefined;
    const term = q.trim();
    if (!term) { setData(null); setLoading(false); setError(null); return undefined; }
    const ctrl = new AbortController();
    setLoading(true);
    const t = setTimeout(() => {
      api.search(term, { limit: 8, signal: ctrl.signal })
        .then((d) => { setData(d); setError(null); setActive(0); })
        .catch((e) => { if (e.name !== 'AbortError') { setError(e); setData(null); } })
        .finally(() => { if (!ctrl.signal.aborted) setLoading(false); });
    }, 200);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [q, open]);

  const remember = (term) => {
    const t = String(term || '').trim();
    if (!t) return;
    const next = [t, ...recent.filter((r) => r.toLowerCase() !== t.toLowerCase())].slice(0, 8);
    setRecent(next);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* */ }
  };
  const clearRecent = () => { setRecent([]); try { localStorage.removeItem(RECENT_KEY); } catch { /* */ } };

  const askAI = useCallback((term) => {
    setOpen(false);
    window.dispatchEvent(new CustomEvent('cv:ai-open', { detail: { q: term } }));
  }, []);

  // Lista plana de opciones navegables (en orden visual)
  const groups = useMemo(() => {
    const term = q.trim();
    if (!term) {
      return [
        recent.length ? { key: 'recent', title: 'Búsquedas recientes', items: recent.map((r) => ({ id: `r-${r}`, kind: 'recent', label: r, run: () => setQ(r) })) } : null,
        { key: 'popular', title: 'Categorías populares', items: POPULAR.map((c) => ({ id: `pc-${c.slug}`, kind: 'category', label: c.name, icon: c.icon, to: `/categoria/${c.slug}` })) },
        { key: 'quick', title: 'Accesos rápidos', items: QUICK.map((x) => ({ id: `q-${x.to}`, kind: 'quick', label: x.label, icon: x.icon, to: x.to })) },
      ].filter(Boolean);
    }
    const d = data || {};
    const out = [];
    if (d.movies?.length) out.push({ key: 'movies', title: 'Películas', items: d.movies.map((m) => ({ id: `m-${m.id}`, kind: 'movie', label: m.title, img: m.posterSmall || m.poster, meta: [m.year, m.rating ? `★ ${fmtRating(m.rating)}` : null].filter(Boolean).join(' · '), to: `/pelicula/${m.id}` })) });
    if (d.people?.length) out.push({ key: 'people', title: 'Personas', items: d.people.map((p) => ({ id: `p-${p.id}`, kind: 'person', label: p.name, img: p.photo, round: true, meta: [DEPT[p.department] || p.department, p.knownFor?.slice(0, 2).join(', ')].filter(Boolean).join(' · '), to: `/persona/${p.id}` })) });
    if (d.categories?.length) out.push({ key: 'cats', title: 'Categorías', items: d.categories.map((c) => ({ id: `c-${c.slug}`, kind: 'category', label: c.name, icon: c.icon || CATEGORY_BY_SLUG[c.slug]?.icon, to: `/categoria/${c.slug}` })) });
    if (d.cinemas?.length) out.push({ key: 'cinemas', title: 'Cines', items: d.cinemas.map((c) => ({ id: `ci-${c.id}`, kind: 'cinema', label: c.name, icon: '📍', meta: [c.city, c.province].filter(Boolean).join(', '), to: `/cines?cinema=${encodeURIComponent(c.id)}` })) });
    if (d.platforms?.length) out.push({ key: 'platforms', title: 'Plataformas', items: d.platforms.map((p) => ({ id: `pl-${p.id}`, kind: 'platform', label: p.name, img: p.logo, icon: '📺', to: `/donde-ver?provider=${p.id}` })) });
    if (d.collections?.length) out.push({ key: 'collections', title: 'Colecciones', items: d.collections.map((c) => ({ id: `co-${c.id}`, kind: 'collection', label: c.name, img: c.poster, icon: '🗂️', to: `/peliculas?q=${encodeURIComponent(c.name)}` })) });
    out.push({ key: 'more', title: 'Más', items: [
      { id: 'all', kind: 'all', label: `Ver todas las películas para «${term}»`, icon: '🔎', to: `/peliculas?q=${encodeURIComponent(term)}` },
      { id: 'ai', kind: 'ai', label: `Preguntar a la IA: ${term}`, icon: '✦', run: () => askAI(term) },
    ] });
    return out;
  }, [q, data, recent, askAI]);

  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  useEffect(() => { if (active >= flat.length) setActive(0); }, [flat.length, active]);

  const choose = (item) => {
    if (!item) return;
    if (q.trim() && item.kind !== 'recent') remember(q.trim());
    if (item.run) { item.run(); return; }
    setOpen(false);
    navigate(item.to);
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (flat.length ? (a + 1) % flat.length : 0)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (flat.length ? (a - 1 + flat.length) % flat.length : 0)); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (flat[active]) choose(flat[active]);
      else if (q.trim()) { remember(q.trim()); setOpen(false); navigate(`/peliculas?q=${encodeURIComponent(q.trim())}`); }
    } else if (e.key === 'Escape') { e.preventDefault(); close(); }
  };

  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  if (!open) return null;

  const term = q.trim();
  const suggestions = [...new Set([data?.corrected, ...(data?.didYouMean || [])].filter((s) => s && s.toLowerCase() !== term.toLowerCase()))].slice(0, 4);
  const noResults = term && data && !loading && !['movies', 'people', 'categories', 'cinemas', 'platforms', 'collections'].some((k) => data[k]?.length);
  let idx = -1;

  return (
    <div className="gs-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="gs-panel" role="dialog" aria-modal="true" aria-label="Buscador global de CineVerso">
        <div className="gs-bar">
          <svg className="gs-bar__icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M10.5 3a7.5 7.5 0 0 1 5.96 12.06l4.24 4.24-1.4 1.4-4.24-4.24A7.5 7.5 0 1 1 10.5 3Zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11Z" /></svg>
          <input
            ref={inputRef}
            className="gs-input"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Películas, actores, directores, categorías, cines…"
            role="combobox"
            aria-expanded="true"
            aria-controls="gs-listbox"
            aria-autocomplete="list"
            aria-activedescendant={flat[active] ? `gs-opt-${active}` : undefined}
            autoComplete="off"
            spellCheck="false"
            enterKeyHint="search"
          />
          {loading && <span className="gs-spinner" aria-label="Buscando" />}
          <button type="button" className="gs-close" onClick={close} aria-label="Cerrar buscador"><kbd>Esc</kbd></button>
        </div>

        {suggestions.length > 0 && (
          <div className="gs-dym">
            <span>¿Quizás quisiste decir…?</span>
            {suggestions.map((s) => <button type="button" key={s} className="chip" onClick={() => setQ(s)}>{s}</button>)}
          </div>
        )}

        <div className="gs-results" ref={listRef} id="gs-listbox" role="listbox" aria-label="Resultados">
          {error && <p className="gs-msg" role="alert">No se ha podido buscar: {error.message}</p>}
          {noResults && <p className="gs-msg">Sin resultados para «{term}». Prueba con otra escritura o pregunta a la IA.</p>}
          {groups.map((g) => (
            <div className="gs-group" key={g.key} role="group" aria-label={g.title}>
              <div className="gs-group__head">
                <span>{g.title}</span>
                {g.key === 'recent' && <button type="button" className="gs-clear" onClick={clearRecent}>Borrar</button>}
              </div>
              <div className={`gs-group__items ${g.key === 'popular' ? 'is-chips' : ''}`}>
                {g.items.map((it) => {
                  idx += 1;
                  const i = idx;
                  return (
                    <div
                      key={it.id}
                      id={`gs-opt-${i}`}
                      data-idx={i}
                      role="option"
                      aria-selected={i === active}
                      className={`gs-item gs-item--${it.kind} ${i === active ? 'is-active' : ''}`}
                      onMouseMove={() => { if (active !== i) setActive(i); }}
                      onClick={() => choose(it)}
                    >
                      {it.img ? <img className={`gs-thumb ${it.round ? 'is-round' : ''} ${it.kind === 'movie' || it.kind === 'collection' ? 'is-poster' : ''}`} src={it.img} alt="" loading="lazy" decoding="async" />
                        : <span className={`gs-thumb gs-thumb--icon ${it.round ? 'is-round' : ''}`} aria-hidden="true">{it.icon || (it.kind === 'recent' ? '↺' : it.kind === 'person' ? '👤' : it.kind === 'movie' ? '🎬' : '•')}</span>}
                      <span className="gs-item__text">
                        <span className="gs-item__label">{it.label}</span>
                        {it.meta && <span className="gs-item__meta">{it.meta}</span>}
                      </span>
                      <span className="gs-item__enter" aria-hidden="true">↵</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="gs-foot" aria-hidden="true">
          <span><kbd>↑</kbd><kbd>↓</kbd> navegar</span>
          <span><kbd>↵</kbd> abrir</span>
          <span><kbd>Esc</kbd> cerrar</span>
          <span className="gs-foot__brand">Búsqueda tolerante a errores · TMDB + índice local</span>
        </div>
      </div>
    </div>
  );
}
