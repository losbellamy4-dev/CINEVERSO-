import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CATEGORIES, CATEGORY_BY_SLUG } from '@shared/categories.js';
import { api } from '../lib/api.js';
import { fmtRating, prefersReducedMotion } from '../lib/format.js';
import CategoryFX, { loadCategoryFont, themeVars } from '../components/CategoryFX.jsx';
import MovieGrid from '../components/MovieGrid.jsx';
import Section from '../components/Section.jsx';
import Reveal from '../components/Reveal.jsx';
import FavButton from '../components/FavButton.jsx';
import UpdatedAt from '../components/UpdatedAt.jsx';
import { ErrorState, EmptyState, Skeleton } from '../components/Feedback.jsx';
import '../styles/pages/category.css';

const SORTS = [
  { id: 'popularity', label: 'Popularidad' },
  { id: 'rating', label: 'Mejor valoradas' },
  { id: 'date', label: 'Más recientes' },
];

// Variantes de hero según el «mood» del tema (mapa explícito + hash para el resto)
const VARIANTS = ['center', 'split', 'glitch', 'editorial'];
const MOOD_VARIANT = {
  'épico': 'center', heroico: 'center', explosivo: 'center', devastador: 'center', 'mágico': 'center', 'cósmico': 'center',
  'íntimo': 'split', 'cálido': 'split', humano: 'split', 'poético': 'split', acogedor: 'split', 'nostálgico': 'split', elegante: 'split',
  disruptivo: 'glitch', 'tecnológico': 'glitch', futurista: 'glitch', opresivo: 'glitch', tenso: 'glitch',
};
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const heroVariant = (mood = '') => MOOD_VARIANT[mood] || VARIANTS[hashStr(mood) % VARIANTS.length];
const todayKey = () => new Date().toISOString().slice(0, 10);
const nf = new Intl.NumberFormat('es-ES');
const dedupe = (arr) => { const seen = new Set(); return arr.filter((m) => m && !seen.has(m.id) && seen.add(m.id)); };

function AnimatedTitle({ text, variant }) {
  return (
    <h1 className={`cat-title cat-title--${variant}`} aria-label={text} data-text={text}>
      {[...text].map((ch, i) => (
        <span key={i} className="cat-ch" style={{ '--ci': i }} aria-hidden="true">{ch === ' ' ? ' ' : ch}</span>
      ))}
    </h1>
  );
}

function CategoryNotFound({ slug }) {
  const suggestions = CATEGORIES.slice(0, 8);
  return (
    <div className="cat-notfound container">
      <p className="cat-notfound-icon" aria-hidden="true">🎞️</p>
      <h1 className="display">Esta categoría no existe</h1>
      <p className="muted">No encontramos ninguna colección llamada «{slug}». Quizá te interese alguna de estas:</p>
      <div className="cat-related-list">
        {suggestions.map((c) => (
          <Link key={c.slug} to={`/categoria/${c.slug}`} className="cat-related-chip" style={themeVars(c.theme)}>
            <span aria-hidden="true">{c.icon}</span> {c.name}
          </Link>
        ))}
      </div>
      <Link to="/categorias" className="btn btn-primary">Ver las 35 categorías</Link>
    </div>
  );
}

/* Galería animada: flipbook que avanza solo (como un GIF) + mosaico con parallax */
function Gallery({ images, name }) {
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(() => !prefersReducedMotion());
  const [hover, setHover] = useState(false);
  const stripRef = useRef(null);
  const masonryRef = useRef(null);
  const frames = images.slice(0, 16);

  useEffect(() => {
    if (!playing || hover || frames.length < 2) return undefined;
    const t = setInterval(() => setIdx((i) => (i + 1) % frames.length), 1400);
    return () => clearInterval(t);
  }, [playing, hover, frames.length]);

  useEffect(() => {
    const strip = stripRef.current;
    const el = strip?.children[idx];
    if (strip && el) strip.scrollTo({ left: el.offsetLeft - strip.clientWidth / 2 + el.clientWidth / 2, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [idx]);

  // Parallax del mosaico (solo en vista y sin movimiento reducido)
  useEffect(() => {
    const el = masonryRef.current;
    if (!el || prefersReducedMotion()) return undefined;
    let raf = 0, active = false;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const p = (window.innerHeight / 2 - (r.top + r.height / 2)) / window.innerHeight;
      el.style.setProperty('--par', p.toFixed(3));
    };
    const onScroll = () => { if (active && !raf) raf = requestAnimationFrame(update); };
    const io = new IntersectionObserver(([e]) => { active = e.isIntersecting; if (active) onScroll(); });
    io.observe(el);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { io.disconnect(); window.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, []);

  const cols = [[], [], []];
  images.forEach((src, i) => cols[i % 3].push(src));

  return (
    <div className="cat-gallery">
      <div className="cat-flip" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
        <div className="cat-flip-frame">
          {frames.map((src, i) => (
            <img key={src} src={src} alt={i === idx ? `Fotograma ${i + 1} de ${frames.length} de ${name}` : ''} aria-hidden={i !== idx}
              className={i === idx ? 'is-on' : ''} loading={i < 2 ? 'eager' : 'lazy'} decoding="async" />
          ))}
          <div className="cat-flip-perf" aria-hidden="true" />
          <span className="cat-flip-badge">Galería animada · {idx + 1}/{frames.length}</span>
          <div className="cat-flip-ctrl">
            <button type="button" className="btn btn-icon btn-glass btn-sm" onClick={() => setIdx((i) => (i - 1 + frames.length) % frames.length)} aria-label="Fotograma anterior">‹</button>
            <button type="button" className="btn btn-icon btn-glass btn-sm" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pausar galería' : 'Reproducir galería'}>{playing ? '❚❚' : '▶'}</button>
            <button type="button" className="btn btn-icon btn-glass btn-sm" onClick={() => setIdx((i) => (i + 1) % frames.length)} aria-label="Fotograma siguiente">›</button>
          </div>
        </div>
        <div className="cat-flip-strip" ref={stripRef}>
          {frames.map((src, i) => (
            <button key={src} type="button" className={`cat-flip-thumb ${i === idx ? 'is-on' : ''}`} onClick={() => setIdx(i)} aria-label={`Ver fotograma ${i + 1}`}>
              <img src={src} alt="" loading="lazy" decoding="async" />
            </button>
          ))}
        </div>
      </div>
      {images.length >= 6 && (
        <div className="cat-masonry" ref={masonryRef} aria-hidden="true">
          {cols.map((col, c) => (
            <div key={c} className="cat-masonry-col" style={{ '--f': [-70, 50, -30][c] }}>
              {col.map((src) => <img key={src} src={src} alt="" loading="lazy" decoding="async" />)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function FeatureCard({ movie, rank, big }) {
  const img = movie.backdrop || movie.poster;
  return (
    <article className={`cat-feature ${big ? 'is-big' : ''}`}>
      {img && <img className="cat-feature-img" src={img} alt="" loading="lazy" decoding="async" />}
      <div className="cat-feature-shade" aria-hidden="true" />
      <span className="cat-feature-rank" aria-hidden="true">{String(rank).padStart(2, '0')}</span>
      <div className="cat-feature-body">
        <h3 className="cat-feature-title">{movie.title}</h3>
        <p className="cat-feature-meta">
          {movie.year && <span>{movie.year}</span>}
          <span className="cat-star">★ {fmtRating(movie.rating)}</span>
          {movie.genres?.slice(0, 2).map((g) => <span key={g}>{g}</span>)}
        </p>
        {movie.overview && <p className="cat-feature-overview">{movie.overview}</p>}
        <div className="cat-feature-actions">
          <Link to={`/pelicula/${movie.id}`} className="btn btn-primary btn-sm">Ver ficha</Link>
          <FavButton movie={movie} />
        </div>
      </div>
    </article>
  );
}

function CategoryView({ base }) {
  const theme = base.theme || {};
  const variant = heroVariant(theme.mood);
  const [first, setFirst] = useState(null);
  const [items, setItems] = useState([]);
  const [sort, setSort] = useState('popularity');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const [gridLoading, setGridLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);
  const [moreError, setMoreError] = useState(null);
  const reqRef = useRef(0);

  useEffect(() => { loadCategoryFont(theme); document.title = `${base.name} · CineVerso`; }, [base, theme]);

  const fetchPage = useCallback(async (p, s, mode) => {
    const id = ++reqRef.current;
    if (mode === 'init') setStatus('loading');
    if (mode === 'replace') setGridLoading(true);
    if (mode === 'append') { setLoadingMore(true); setMoreError(null); }
    try {
      const data = await api.category(base.slug, { page: p, sort: s });
      if (id !== reqRef.current) return;
      const results = Array.isArray(data?.results) ? data.results : [];
      if (mode === 'init') setFirst(data);
      setItems((prev) => (mode === 'append' ? dedupe([...prev, ...results]) : results));
      setPage(data?.page || p);
      setTotalPages(data?.totalPages || 1);
      if (typeof data?.totalResults === 'number') setTotal(data.totalResults);
      setError(null);
      setStatus('ready');
    } catch (e) {
      if (id !== reqRef.current) return;
      if (mode === 'append') setMoreError(e);
      else { setError(e); if (mode === 'init') setStatus('error'); }
    } finally {
      if (id === reqRef.current) { setGridLoading(false); setLoadingMore(false); }
    }
  }, [base.slug]);

  useEffect(() => { fetchPage(1, 'popularity', 'init'); }, [fetchPage]);

  const changeSort = (s) => { if (s === sort) return; setSort(s); fetchPage(1, s, 'replace'); };

  const top = first?.results || [];
  const heroMovie = top.find((m) => m.backdrop) || null;
  const heroImg = heroMovie?.backdrop || first?.gallery?.[0] || null;
  const featured = top.slice(0, 3);
  const posters = top.filter((m) => m.poster).slice(0, 3);
  const people = (first?.people || []).slice(0, 18);
  const gallery = useMemo(() => [...new Set((first?.gallery || []).filter(Boolean))], [first]);
  const related = first?.related || [];
  const daily = useMemo(() => {
    if (!top.length) return null;
    const pool = top.length > 3 ? top.slice(3) : top;
    return pool[hashStr(`${todayKey()}:${base.slug}`) % pool.length];
  }, [top, base.slug]);
  const fallbackRelated = useMemo(() => {
    const i = CATEGORIES.findIndex((c) => c.slug === base.slug);
    return [1, 2, 3, 4, 5, 6].map((k) => CATEGORIES[(i + k) % CATEGORIES.length]);
  }, [base.slug]);

  const pageCls = ['cat-page', `cat-v-${variant}`, theme.mono ? 'is-mono' : '', theme.sepia ? 'is-sepia' : ''].join(' ');
  const countLabel = total != null ? `${nf.format(total)} ${total === 1 ? 'película' : 'películas'}` : null;
  const scrollTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });

  return (
    <div className={pageCls} style={themeVars(theme)} data-effect={theme.effect} data-mood={theme.mood}>
      <CategoryFX effect={theme.effect} theme={theme} fixed />

      {/* ── Hero ── */}
      <header className={`cat-hero cat-hero--${variant}`}>
        <div className="cat-hero-media" aria-hidden="true">
          {heroImg ? <img src={heroImg} alt="" className="cat-kenburns" fetchpriority="high" /> : <div className="cat-hero-gradient" />}
          <div className="cat-hero-scrim" />
          <span className="cat-hero-watermark">{base.icon}</span>
        </div>
        <div className="container cat-hero-inner">
          <div className="cat-hero-text">
            <p className="cat-eyebrow">
              <span aria-hidden="true">{base.icon}</span> {base.original ? 'Categoría original' : 'Nueva colección'} · <Link to="/categorias">Categorías</Link>
            </p>
            {variant === 'glitch' && <p className="cat-code" aria-hidden="true">// {base.slug.toUpperCase()} · {theme.mood?.toUpperCase()}</p>}
            <AnimatedTitle text={base.name} variant={variant} />
            <p className="cat-tagline">{base.tagline}</p>
            <p className="cat-desc">{base.description}</p>
            <div className="cat-hero-meta">
              {status === 'loading' && <Skeleton w={140} h={30} radius={999} />}
              {countLabel && <span className="cat-pill cat-pill--accent">{countLabel}</span>}
              {heroMovie && <span className="cat-pill">Imagen: {heroMovie.title}</span>}
            </div>
            <div className="cat-hero-cta">
              <button type="button" className="btn btn-primary" onClick={() => scrollTo('cat-todas')}>Ver películas</button>
              {daily && <button type="button" className="btn btn-glass" onClick={() => scrollTo('cat-hoy')}>Recomendación del día</button>}
            </div>
          </div>
          {variant === 'split' && posters.length > 0 && (
            <div className="cat-stack" aria-hidden="true">
              {posters.map((m, i) => (
                <Link key={m.id} to={`/pelicula/${m.id}`} className="cat-stack-card" style={{ '--k': i }} tabIndex={-1}>
                  <img src={m.poster} alt="" decoding="async" />
                </Link>
              ))}
            </div>
          )}
        </div>
        <div className="cat-scroll-hint" aria-hidden="true"><span /></div>
      </header>

      <div className="cat-content">
        {status === 'error' && (
          <div className="container cat-error">
            <ErrorState error={error} onRetry={() => fetchPage(1, sort, 'init')} />
          </div>
        )}

        {status === 'loading' && (
          <div className="container cat-loading">
            <div className="cat-features">
              {[0, 1, 2].map((i) => <Skeleton key={i} h={i === 0 ? 420 : 200} radius={18} className={i === 0 ? 'is-big' : ''} />)}
            </div>
          </div>
        )}

        {status !== 'error' && featured.length > 0 && (
          <Section eyebrow={base.name} title="Destacadas" subtitle="Las más populares de la colección ahora mismo, según TMDB." id="cat-destacadas" className="cat-section">
            <div className="cat-features">
              {featured.map((m, i) => (
                <Reveal key={m.id} delay={i * 90} className={i === 0 ? 'cat-features-big' : ''}>
                  <FeatureCard movie={m} rank={i + 1} big={i === 0} />
                </Reveal>
              ))}
            </div>
          </Section>
        )}

        {people.length > 0 && (
          <Section eyebrow="Rostros frecuentes" title="Protagonistas" subtitle="Intérpretes que más se repiten en esta categoría." id="cat-protagonistas" className="cat-section">
            <div className="cat-people">
              {people.map((p, i) => (
                <Link key={p.id} to={`/persona/${p.id}`} className="cat-person" style={{ '--d': `${i * 40}ms` }}>
                  <span className="cat-person-photo">
                    {p.photo ? <img src={p.photo} alt="" loading="lazy" decoding="async" /> : <span className="cat-person-initials" aria-hidden="true">{p.name?.split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>}
                  </span>
                  <span className="cat-person-name">{p.name}</span>
                  {p.knownFor?.length > 0 && <span className="cat-person-known">{p.knownFor.slice(0, 2).join(' · ')}</span>}
                </Link>
              ))}
            </div>
          </Section>
        )}

        {status !== 'error' && (
          <Section
            eyebrow="Catálogo" title="Todas las películas" id="cat-todas" className="cat-section"
            subtitle={countLabel ? `${countLabel} en esta colección (desde 1970).` : undefined}
            action={first?.updatedAt ? <UpdatedAt iso={first.updatedAt} stale={first.stale} source="TMDB" /> : null}
          >
            <div className="cat-sorts" role="tablist" aria-label="Ordenar películas">
              {SORTS.map((s) => (
                <button key={s.id} type="button" role="tab" aria-selected={sort === s.id} className={`chip ${sort === s.id ? 'is-active' : ''}`} onClick={() => changeSort(s.id)}>{s.label}</button>
              ))}
            </div>
            {error && status === 'ready' && <ErrorState error={error} compact onRetry={() => fetchPage(1, sort, 'replace')} />}
            {status === 'ready' && !gridLoading && items.length === 0 && !error ? (
              <EmptyState icon={base.icon} title="Sin películas por ahora" text="TMDB no devuelve títulos para esta colección en este momento." />
            ) : (
              <MovieGrid movies={items} loading={status === 'loading' || gridLoading} skeleton={12} />
            )}
            {status === 'ready' && items.length > 0 && (
              <div className="cat-more">
                <p className="muted">Mostrando {nf.format(items.length)}{total != null ? ` de ${nf.format(total)}` : ''}</p>
                {moreError && <p className="cat-more-error">No se pudo cargar más: {moreError.message}</p>}
                {page < totalPages && (
                  <button type="button" className="btn btn-glass" disabled={loadingMore} onClick={() => fetchPage(page + 1, sort, 'append')}>
                    {loadingMore ? 'Cargando…' : 'Cargar más'}
                  </button>
                )}
              </div>
            )}
          </Section>
        )}

        {gallery.length > 0 && (
          <Section eyebrow="Fotogramas" title="Galería animada" subtitle="Imágenes de las películas de la colección (TMDB). Pasa el cursor para pausar." id="cat-galeria" className="cat-section">
            <Gallery images={gallery} name={base.name} />
          </Section>
        )}

        {daily && (
          <Section eyebrow={`Hoy, ${new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}`} title="Recomendación del día" id="cat-hoy" className="cat-section">
            <Reveal className="cat-daily">
              {daily.backdrop && <img className="cat-daily-bg" src={daily.backdrop} alt="" loading="lazy" decoding="async" />}
              <div className="cat-daily-inner">
                {daily.poster && <img className="cat-daily-poster" src={daily.poster} alt={`Póster de ${daily.title}`} loading="lazy" decoding="async" />}
                <div className="cat-daily-text">
                  <p className="cat-daily-kicker">Elegida para hoy entre las películas de {base.name}</p>
                  <h3 className="cat-daily-title">{daily.title}</h3>
                  <p className="cat-feature-meta">
                    {daily.year && <span>{daily.year}</span>}
                    <span className="cat-star">★ {fmtRating(daily.rating)}</span>
                    {daily.genres?.slice(0, 3).map((g) => <span key={g}>{g}</span>)}
                  </p>
                  {daily.overview && <p className="cat-daily-overview">{daily.overview}</p>}
                  <div className="cat-feature-actions">
                    <Link to={`/pelicula/${daily.id}`} className="btn btn-primary">Ver ficha</Link>
                    <FavButton movie={daily} withLabel />
                  </div>
                </div>
              </div>
            </Reveal>
          </Section>
        )}

        <Section eyebrow="Sigue explorando" title={related.length ? 'Categorías relacionadas' : 'Otras categorías'} id="cat-relacionadas" className="cat-section">
          <div className="cat-related-list">
            {(related.length ? related : fallbackRelated).map((r) => {
              const c = CATEGORY_BY_SLUG[r.slug];
              return (
                <Link key={r.slug} to={`/categoria/${r.slug}`} className="cat-related-chip" style={c ? { ...themeVars(c.theme), fontFamily: c.theme.font } : undefined}>
                  <span aria-hidden="true">{r.icon || c?.icon}</span> {r.name || c?.name}
                </Link>
              );
            })}
          </div>
          <Link to="/categorias" className="cat-all-link">Ver todas las categorías →</Link>
        </Section>
      </div>
    </div>
  );
}

export default function Category() {
  const { slug } = useParams();
  const base = CATEGORY_BY_SLUG[slug];
  if (!base) return <CategoryNotFound slug={slug} />;
  return <CategoryView key={slug} base={base} />;
}
