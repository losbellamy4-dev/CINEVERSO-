import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { CATEGORIES } from '@shared/categories.js';
import { useStore } from '../lib/store.js';

const KINEPOLIS_URL = 'https://kinepolis.es/cines/kinepolis-madrid-ciudad-de-la-imagen/informacion/';
const openSearch = () => window.dispatchEvent(new CustomEvent('cv:search-open'));

const MOVIE_LINKS = [
  { to: '/peliculas', label: 'Catálogo completo', desc: 'Todo el cine desde 1970 con filtros', icon: '🎞️' },
  { to: '/peliculas?sort=date', label: 'Estrenos recientes', desc: 'Lo último en llegar', icon: '🆕' },
  { to: '/peliculas?sort=rating', label: 'Mejor valoradas', desc: 'Las notas más altas', icon: '⭐' },
  { to: '/donde-ver', label: '¿Dónde ver?', desc: 'Plataformas en España', icon: '📺' },
  { to: '/recomendador', label: '¿Qué vemos hoy?', desc: 'Recomendador inteligente', icon: '🎲' },
  { to: '/favoritos', label: 'Mis favoritos', desc: 'Tu lista personal', icon: '❤️' },
];

function Dropdown({ label, children, wide = false, active }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const timer = useRef();
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname, loc.search]);
  useEffect(() => {
    const onDoc = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', onDoc);
    return () => document.removeEventListener('pointerdown', onDoc);
  }, []);
  return (
    <div className={`nav-dd ${open ? 'is-open' : ''} ${wide ? 'is-wide' : ''}`} ref={ref}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') { clearTimeout(timer.current); setOpen(true); } }}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') timer.current = setTimeout(() => setOpen(false), 160); }}
      onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
      <button className={`nav-link ${active ? 'active' : ''}`} aria-expanded={open} aria-haspopup="true" onClick={() => setOpen((o) => !o)}>
        {label} <span className="dd-caret" aria-hidden="true">▾</span>
      </button>
      <div className="dd-panel glass" role="menu">{children}</div>
    </div>
  );
}

export default function Header() {
  const [scrolled, setScrolled] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const { favorites } = useStore();
  const loc = useLocation();
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll(); window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => setDrawer(false), [loc.pathname]);
  useEffect(() => { document.body.classList.toggle('no-scroll', drawer); }, [drawer]);
  const isMovies = ['/peliculas', '/donde-ver', '/recomendador', '/favoritos'].includes(loc.pathname) || loc.pathname.startsWith('/pelicula/');
  const isCats = loc.pathname.startsWith('/categoria');

  return (
    <header className={`site-header ${scrolled ? 'is-scrolled' : ''}`}>
      <div className="header-inner container">
        <Link to="/" className="brand" aria-label="CineVerso — inicio">
          <span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
          <span className="brand-name">CINE<b>VERSO</b></span>
        </Link>

        <nav className="main-nav" aria-label="Principal">
          <NavLink to="/" end className="nav-link">Inicio</NavLink>
          <Dropdown label="Películas" active={isMovies}>
            <div className="dd-list">
              {MOVIE_LINKS.map((l, i) => (
                <Link key={l.to} to={l.to} className="dd-item" role="menuitem" style={{ '--i': i }}>
                  <span className="dd-icon">{l.icon}</span>
                  <span><strong>{l.label}</strong><small>{l.desc}</small></span>
                </Link>
              ))}
            </div>
          </Dropdown>
          <Dropdown label="Categorías" wide active={isCats}>
            <div className="dd-cats">
              {CATEGORIES.map((c, i) => (
                <Link key={c.slug} to={`/categoria/${c.slug}`} className="dd-cat" role="menuitem" style={{ '--c': c.theme.accent, '--i': i }}>
                  <span aria-hidden="true">{c.icon}</span>{c.name}
                </Link>
              ))}
            </div>
            <Link to="/categorias" className="dd-all">Ver las 35 categorías →</Link>
          </Dropdown>
          <NavLink to="/cines" className="nav-link">Cines de España</NavLink>
          <NavLink to="/ai" className="nav-link nav-ai"><span className="ai-spark" aria-hidden="true">✦</span> CineVerso AI</NavLink>
        </nav>

        <div className="header-actions">
          <button className="search-trigger" onClick={openSearch} aria-label="Buscar (Ctrl+K)">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M10.5 3a7.5 7.5 0 0 1 5.96 12.06l4.24 4.24-1.4 1.4-4.24-4.24A7.5 7.5 0 1 1 10.5 3zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z" /></svg>
            <span className="search-label">Buscar películas, actores, cines…</span>
            <kbd>Ctrl K</kbd>
          </button>
          <Link to="/favoritos" className="btn-icon fav-link" aria-label={`Favoritos (${favorites.length})`}>
            <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path d="M12 21s-7.5-4.6-10-9.3C.4 8.4 2.3 4.5 6 4.1c2.1-.2 3.9.9 6 3.1 2.1-2.2 3.9-3.3 6-3.1 3.7.4 5.6 4.3 4 7.6C19.5 16.4 12 21 12 21z" /></svg>
            {favorites.length > 0 && <span className="count-badge">{favorites.length}</span>}
          </Link>
          <a href={KINEPOLIS_URL} target="_blank" rel="noopener noreferrer" className="btn btn-kinepolis">
            <span aria-hidden="true">🎟</span> Kinépolis
          </a>
          <button className={`burger ${drawer ? 'is-open' : ''}`} onClick={() => setDrawer((d) => !d)} aria-label="Menú" aria-expanded={drawer}>
            <span /><span /><span />
          </button>
        </div>
      </div>

      <div className={`drawer ${drawer ? 'is-open' : ''}`} aria-hidden={!drawer}>
        <div className="drawer-backdrop" onClick={() => setDrawer(false)} />
        <nav className="drawer-panel" aria-label="Menú móvil">
          {[
            ['/', 'Inicio', '🏠'], ['/peliculas', 'Películas', '🎞️'], ['/categorias', 'Categorías', '🗂️'], ['/cines', 'Cines de España', '📍'],
            ['/donde-ver', '¿Dónde ver?', '📺'], ['/recomendador', '¿Qué vemos hoy?', '🎲'], ['/favoritos', `Favoritos (${favorites.length})`, '❤️'],
            ['/ai', 'CineVerso AI', '✦'], ['/estado', 'Estado y actualización', '⏱'],
          ].map(([to, label, icon], i) => (
            <NavLink key={to} to={to} end={to === '/'} className="drawer-link" style={{ '--i': i }} tabIndex={drawer ? 0 : -1}>
              <span aria-hidden="true">{icon}</span>{label}
            </NavLink>
          ))}
          <a href={KINEPOLIS_URL} target="_blank" rel="noopener noreferrer" className="btn btn-kinepolis drawer-kine" tabIndex={drawer ? 0 : -1}>🎟 Kinépolis Madrid · Ciudad de la Imagen</a>
        </nav>
      </div>
    </header>
  );
}
