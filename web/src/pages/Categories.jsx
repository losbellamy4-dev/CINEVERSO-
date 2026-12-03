import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CATEGORIES, CATEGORY_SYNONYMS } from '@shared/categories.js';
import { api } from '../lib/api.js';
import { isTouch } from '../lib/format.js';
import { loadCategoryFonts, themeVars } from '../components/CategoryFX.jsx';
import '../styles/pages/categories.css';

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const FILTERS = [
  { id: 'all', label: 'Todas' },
  { id: 'original', label: 'Originales' },
  { id: 'new', label: 'Nuevas' },
];
// Patrón bento (se repite): tamaños de tarjeta en la rejilla densa
const PATTERN = ['xl', 'sm', 'tall', 'sm', 'wide', 'sm', 'sm', 'tall', 'wide', 'sm', 'sm', 'sm'];

function haystack(c) {
  return norm([c.name, c.slug, c.tagline, ...(CATEGORY_SYNONYMS[c.slug] || [])].join(' '));
}

function CategoryCard({ cat, index, size, active, onActivate }) {
  const navigate = useNavigate();
  const t = cat.theme || {};
  const handleMove = (e) => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
    el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
    el.style.setProperty('--px', (x - 0.5).toFixed(3));
    el.style.setProperty('--py', (y - 0.5).toFixed(3));
  };
  const handleLeave = (e) => {
    const el = e.currentTarget;
    el.style.setProperty('--px', '0');
    el.style.setProperty('--py', '0');
  };
  const handleClick = (e) => {
    // Táctil: primer toque revela, segundo navega
    if (isTouch() && !active) {
      e.preventDefault();
      onActivate(cat.slug);
      return;
    }
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
    e.preventDefault();
    navigate(`/categoria/${cat.slug}`);
  };
  const cls = [
    'cats-card', `cats-card--${size}`,
    active ? 'is-active' : '',
    t.mono ? 'is-mono' : '', t.sepia ? 'is-sepia' : '',
    cat.cover ? 'has-cover' : 'no-cover',
  ].join(' ');
  return (
    <Link
      to={`/categoria/${cat.slug}`}
      className={cls}
      style={{ ...themeVars(t), '--i': index }}
      data-effect={t.effect}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      onClick={handleClick}
      aria-label={`${cat.name}: ${cat.tagline}`}
    >
      <div className="cats-card-bg" aria-hidden="true">
        {cat.cover
          ? <img src={cat.cover} alt="" loading="lazy" decoding="async" />
          : <div className="cats-card-gradient" />}
      </div>
      <div className="cats-card-pattern" aria-hidden="true" />
      <div className="cats-card-light" aria-hidden="true" />
      <div className="cats-card-shade" aria-hidden="true" />
      <span className="cats-card-icon" aria-hidden="true">{cat.icon}</span>
      <span className={`cats-badge ${cat.original ? 'is-original' : 'is-new'}`}>{cat.original ? 'Original' : 'Nueva'}</span>
      <div className="cats-card-body">
        <h3 className="cats-card-title">{cat.name}</h3>
        <p className="cats-card-tagline">{cat.tagline}</p>
        <div className="cats-card-more">
          <div>
            <p>{cat.description}</p>
            <span className="cats-card-cta">Explorar <span aria-hidden="true">→</span></span>
          </div>
        </div>
      </div>
    </Link>
  );
}

export default function Categories() {
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [remote, setRemote] = useState(null); // { [slug]: {cover,...} }
  const [error, setError] = useState(null);
  const [active, setActive] = useState(null);
  const gridRef = useRef(null);

  useEffect(() => { document.title = 'Categorías · CineVerso'; loadCategoryFonts(CATEGORIES.map((c) => c.theme)); }, []);

  const load = useCallback(() => {
    setError(null);
    api.categories()
      .then((list) => {
        const map = {};
        (Array.isArray(list) ? list : []).forEach((c) => { if (c?.slug) map[c.slug] = c; });
        setRemote(map);
      })
      .catch((e) => setError(e));
  }, []);
  useEffect(() => { load(); }, [load]);

  // Cerrar la tarjeta activa (táctil) al tocar fuera
  useEffect(() => {
    if (!active) return undefined;
    const onDown = (e) => { if (!e.target.closest?.('.cats-card')) setActive(null); };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [active]);

  const all = useMemo(() => CATEGORIES.map((c) => {
    const r = remote?.[c.slug];
    return { ...c, name: r?.name || c.name, tagline: r?.tagline || c.tagline, description: r?.description || c.description, cover: r?.cover || null };
  }), [remote]);

  const counts = useMemo(() => ({
    all: all.length,
    original: all.filter((c) => c.original).length,
    new: all.filter((c) => !c.original).length,
  }), [all]);

  const list = useMemo(() => {
    const nq = norm(q);
    return all.filter((c) => (filter === 'all' || (filter === 'original' ? c.original : !c.original)) && (!nq || haystack(c).includes(nq)));
  }, [all, filter, q]);

  const filterIdx = FILTERS.findIndex((f) => f.id === filter);
  const coversLoaded = remote ? Object.values(remote).filter((c) => c.cover).length : 0;

  return (
    <div className="cats-page">
      <header className="cats-hero">
        <div className="cats-hero-bg" aria-hidden="true">
          <span className="cats-orb o1" /><span className="cats-orb o2" /><span className="cats-orb o3" />
        </div>
        <div className="container cats-hero-inner">
          <p className="eyebrow cats-eyebrow">{counts.all} universos de cine</p>
          <h1 className="cats-title display">
            <span className="cats-title-line">Categorías</span>
          </h1>
          <p className="cats-sub">Cada colección tiene su propia identidad: colores, tipografía y efectos. Pasa el cursor (o toca) para asomarte y entra a explorar.</p>
          <div className="cats-stats">
            <span><strong>{counts.original}</strong> originales</span>
            <span><strong>{counts.new}</strong> nuevas</span>
            {remote && <span><strong>{coversLoaded}</strong> portadas de TMDB</span>}
          </div>
        </div>
        <div className="cats-marquee" aria-hidden="true">
          <div className="cats-marquee-track">
            {[...all, ...all].map((c, i) => (
              <span key={`${c.slug}-${i}`} style={{ fontFamily: c.theme.font, color: c.theme.accent }}>
                {c.icon} {c.name}
              </span>
            ))}
          </div>
        </div>
      </header>

      <div className="container cats-toolbar">
        <div className="cats-seg" role="tablist" aria-label="Filtrar categorías" style={{ '--idx': filterIdx }}>
          <span className="cats-seg-ind" aria-hidden="true" />
          {FILTERS.map((f) => (
            <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} className={filter === f.id ? 'is-active' : ''} onClick={() => setFilter(f.id)}>
              {f.label} <span className="cats-seg-count">{counts[f.id]}</span>
            </button>
          ))}
        </div>
        <label className="cats-search">
          <span className="sr-only">Buscar categoría</span>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M11 19a8 8 0 1 1 0-16 8 8 0 0 1 0 16Zm10 2-4.3-4.3" /></svg>
          <input
            type="search" className="input" value={q} onChange={(e) => setQ(e.target.value)}
            placeholder="Busca: terror, anime, western, espacio…" autoComplete="off" enterKeyHint="search"
          />
          {q && <button type="button" className="cats-search-clear" onClick={() => setQ('')} aria-label="Borrar búsqueda">✕</button>}
        </label>
        <p className="cats-count muted" aria-live="polite">{list.length} {list.length === 1 ? 'categoría' : 'categorías'}</p>
      </div>

      {error && (
        <div className="container">
          <div className="cats-notice" role="status">
            <span aria-hidden="true">{error.code === 'TMDB_NOT_CONFIGURED' ? '🔑' : '⚠️'}</span>
            <p>
              {error.code === 'TMDB_NOT_CONFIGURED'
                ? 'Portadas no disponibles: TMDB no está configurado en el servidor. Las categorías funcionan igualmente con su identidad visual; las imágenes aparecerán al conectar TMDB.'
                : `No se pudieron cargar las portadas (${error.message}). Mostramos las categorías con sus colores.`}
            </p>
            <button type="button" className="btn btn-sm btn-ghost" onClick={load}>Reintentar</button>
          </div>
        </div>
      )}

      <div className="container">
        {list.length ? (
          <div className="cats-grid" ref={gridRef} key={filter}>
            {list.map((c, i) => (
              <CategoryCard key={c.slug} cat={c} index={i} size={PATTERN[i % PATTERN.length]} active={active === c.slug} onActivate={setActive} />
            ))}
          </div>
        ) : (
          <div className="cats-empty">
            <p className="cats-empty-icon" aria-hidden="true">🎞️</p>
            <h3>Ninguna categoría coincide con «{q}»</h3>
            <p className="muted">Prueba con otro término (p. ej. «miedo», «naves», «vaqueros») o mira todas.</p>
            <button type="button" className="btn btn-primary" onClick={() => { setQ(''); setFilter('all'); }}>Ver todas</button>
          </div>
        )}
      </div>
    </div>
  );
}
