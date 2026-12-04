import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { CATEGORIES, CATEGORY_BY_SLUG } from '@shared/categories.js';
import MovieRow from '../components/MovieRow.jsx';
import MovieCard from '../components/MovieCard.jsx';
import Section from '../components/Section.jsx';
import Reveal from '../components/Reveal.jsx';
import UpdatedAt from '../components/UpdatedAt.jsx';
import { ErrorState, Skeleton } from '../components/Feedback.jsx';
import useMagnetic from '../hooks/useMagnetic.js';
import { fmtRating, fmtDate, prefersReducedMotion, isTouch } from '../lib/format.js';
import '../styles/pages/home.css';

const BRAND = 'CINEVERSO';
const HOME_CATEGORIES = ['accion', 'ciencia-ficcion', 'terror', 'comedia', 'drama', 'animacion', 'fantasia', 'suspense-thriller', 'romance', 'anime', 'western', 'marvel'];
const SLIDE_MS = 7000;
const LIST_KEYS = ['hero', 'featured', 'nowPlaying', 'upcoming', 'trending', 'hiddenGems', 'classics', 'spanish'];

const openAI = (q) => window.dispatchEvent(new CustomEvent('cv:ai-open', { detail: q ? { q } : {} }));

export default function Home() {
  const [state, setState] = useState({ loading: true, error: null, data: null });
  const [covers, setCovers] = useState({});

  const load = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: null }));
    api.home()
      .then((data) => {
        const empty = !LIST_KEYS.some((k) => (data?.[k] || []).length);
        if (data?.tmdbConfigured === false && empty) {
          setState({ loading: false, error: { code: 'TMDB_NOT_CONFIGURED', message: 'TMDB no está configurado.' }, data: null });
        } else setState({ loading: false, error: null, data });
      })
      .catch((error) => setState({ loading: false, error, data: null }));
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { document.title = 'CineVerso · Todo el cine, en un solo universo'; }, []);
  useEffect(() => {
    let alive = true;
    api.categories()
      .then((list) => { if (alive && Array.isArray(list)) setCovers(Object.fromEntries(list.filter((c) => c.cover).map((c) => [c.slug, c.cover]))); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const { loading, error, data } = state;
  const heroSlides = useMemo(() => (data?.hero || []).filter((m) => m.backdrop).slice(0, 8), [data]);
  const updated = data?.updatedAt || {};
  const list = (k) => data?.[k] || [];
  const hasAny = data && ['featured', 'nowPlaying', 'upcoming', 'trending', 'hiddenGems', 'classics', 'spanish'].some((k) => list(k).length);

  return (
    <div className="home">
      <Hero slides={heroSlides} loading={loading} />

      <div id="home-contenido" className="home-body">
        {error && (
          <Section eyebrow="Estado del catálogo" title="Cartelera en pausa" className="home-error">
            <Reveal><ErrorState error={error} onRetry={load} /></Reveal>
          </Section>
        )}

        {!error && !loading && data && !hasAny && (
          <Section eyebrow="Estado del catálogo" title="Aún no hay películas" className="home-error">
            <ErrorState error={{ message: 'La fuente de datos no ha devuelto películas todavía. Vuelve a intentarlo en unos minutos.' }} onRetry={load} />
          </Section>
        )}

        {!error && (
          <>
            <MovieRow eyebrow="Selección CineVerso" title="Películas destacadas" movies={list('featured')} loading={loading} size="lg" to="/peliculas?sort=rating" />
            <MovieRow
              eyebrow="En cartelera en España"
              title="Estrenos en cines"
              subtitle="Películas que se proyectan ahora mismo en salas españolas."
              movies={list('nowPlaying')}
              loading={loading}
              updatedAt={loading ? undefined : updated.nowPlaying || null}
              to="/cines"
            />
            <Upcoming movies={list('upcoming')} loading={loading} updatedAt={updated.upcoming} />
          </>
        )}

        <CategoriesGrid covers={covers} />

        {!error && (
          <>
            <Tonight movies={list('trending')} loading={loading} />
            <MovieRow
              eyebrow="Lo más visto"
              title="Tendencias de la semana"
              movies={list('trending').slice(0, 10)}
              loading={loading}
              ranked
              updatedAt={loading ? undefined : updated.trending || null}
            />
            {(loading || list('hiddenGems').length || list('classics').length || list('spanish').length) ? (
              <div className="home-discovery">
                <div className="container">
                  <Reveal className="home-discovery__head">
                    <p className="eyebrow">Descubrimiento</p>
                    <h2 className="display home-discovery__title">Más allá de la cartelera</h2>
                    <p className="muted">Películas con gran valoración que no siempre salen en portada, clásicos imprescindibles y lo mejor del cine español.</p>
                  </Reveal>
                </div>
                <MovieRow eyebrow="Pocas veces vistas, muy bien valoradas" title="Joyas ocultas" movies={list('hiddenGems')} loading={loading} />
                <MovieRow eyebrow="1970 – 1989" title="Clásicos 70s-80s" movies={list('classics')} loading={loading} to="/peliculas?yearFrom=1970&yearTo=1989&sort=rating" />
                <MovieRow eyebrow="Hecho en España" title="Cine español" movies={list('spanish')} loading={loading} to="/peliculas?language=es&sort=popularity" />
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

/* ───────────────────────────── HERO ───────────────────────────── */
function Hero({ slides, loading }) {
  const heroRef = useRef(null);
  const primaryRef = useMagnetic(0.3);
  const [{ idx, prev }, setPos] = useState({ idx: 0, prev: -1 });
  const [paused, setPaused] = useState(false);
  const [mounted, setMounted] = useState(() => new Set([0, 1]));
  const reduced = useMemo(() => prefersReducedMotion(), []);
  const touchX = useRef(null);
  const n = slides.length;
  const current = n ? slides[idx % n] : null;

  useEffect(() => { setPos({ idx: 0, prev: -1 }); }, [n]);
  useEffect(() => {
    if (!n) return;
    const nextI = (idx + 1) % n;
    setMounted((s) => (s.has(idx) && s.has(nextI) ? s : new Set([...s, idx, nextI])));
  }, [idx, n]);

  const go = useCallback((i) => {
    if (!n) return;
    setPos((p) => {
      const target = ((i % n) + n) % n;
      return target === p.idx ? p : { idx: target, prev: p.idx };
    });
  }, [n]);
  const next = useCallback(() => go(idx + 1), [go, idx]);
  const prevSlide = useCallback(() => go(idx - 1), [go, idx]);

  // Parallax con el ratón (desactivado en táctil y con movimiento reducido)
  useEffect(() => {
    const el = heroRef.current;
    if (!el || reduced || isTouch()) return undefined;
    let raf = 0, tx = 0, ty = 0;
    const onMove = (e) => {
      const r = el.getBoundingClientRect();
      tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
      if (!raf) raf = requestAnimationFrame(() => {
        raf = 0;
        el.style.setProperty('--px', tx.toFixed(3));
        el.style.setProperty('--py', ty.toFixed(3));
      });
    };
    const onLeave = () => { el.style.setProperty('--px', '0'); el.style.setProperty('--py', '0'); };
    el.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerleave', onLeave);
    return () => { el.removeEventListener('pointermove', onMove); el.removeEventListener('pointerleave', onLeave); cancelAnimationFrame(raf); };
  }, [reduced]);

  const onKeyDown = (e) => {
    if (!n) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); prevSlide(); }
  };
  const onTouchStart = (e) => { touchX.current = e.touches[0]?.clientX ?? null; };
  const onTouchEnd = (e) => {
    if (touchX.current == null || n < 2) return;
    const dx = (e.changedTouches[0]?.clientX ?? touchX.current) - touchX.current;
    touchX.current = null;
    if (Math.abs(dx) > 50) (dx < 0 ? next : prevSlide)();
  };
  const pauseOn = () => setPaused(true);
  const pauseOff = () => setPaused(false);
  const onBlur = (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setPaused(false); };

  const scrollDown = () => {
    document.getElementById('home-contenido')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  };

  return (
    <section
      ref={heroRef}
      className={`home-hero ${paused ? 'is-paused' : ''} ${n ? 'has-slides' : 'is-ambient'} ${reduced ? 'is-reduced' : ''}`}
      aria-roledescription="carrusel"
      aria-label="Películas en portada"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <div className="home-hero__stage" aria-hidden="true">
        <div className="home-hero__ambient">
          <span className="home-hero__orb home-hero__orb--a" />
          <span className="home-hero__orb home-hero__orb--b" />
          <span className="home-hero__orb home-hero__orb--c" />
          <span className="home-hero__beam home-hero__beam--1" />
          <span className="home-hero__beam home-hero__beam--2" />
          <span className="home-hero__beam home-hero__beam--3" />
          <span className="home-hero__projector" />
        </div>
        {slides.map((m, i) => (
          <div key={m.id} className={`home-hero__slide ${i === idx ? 'is-active' : ''} ${i === prev ? 'is-prev' : ''} ${i % 2 ? 'is-odd' : ''}`}>
            {mounted.has(i) && (
              <img className="home-hero__img" src={m.backdrop} alt="" decoding="async" fetchpriority={i === 0 ? 'high' : 'low'} />
            )}
          </div>
        ))}
      </div>
      <div className="home-hero__vignette" aria-hidden="true" />
      <div className="home-hero__sweep" aria-hidden="true" />
      <div className="home-hero__grain" aria-hidden="true" />

      <div className="container home-hero__content" onMouseEnter={pauseOn} onMouseLeave={pauseOff} onFocus={pauseOn} onBlur={onBlur}>
        <p className="eyebrow home-hero__kicker">Plataforma de cine en español</p>
        <h1 className="home-hero__brand" aria-label="CineVerso">
          <span className="home-hero__letters" aria-hidden="true">
            {BRAND.split('').map((ch, i) => <span key={i} className="home-hero__letter" style={{ '--i': i }}>{ch}</span>)}
          </span>
          <span className="home-hero__shine" aria-hidden="true">{BRAND}</span>
        </h1>
        <p className="home-hero__tagline">
          Todo el cine desde <strong>1970</strong>, los <strong>cines de España</strong> en un mapa, <strong>dónde ver</strong> cada película en plataformas legales y <strong>CineVerso AI</strong>, un asistente con IA que funciona en local.
        </p>

        {current ? (
          <div className="home-hero__now" key={current.id} aria-live="polite">
            <p className="home-hero__now-label">
              <span className="home-hero__pulse" aria-hidden="true" /> En portada
              <span className="home-hero__count">{String(idx + 1).padStart(2, '0')} / {String(n).padStart(2, '0')}</span>
            </p>
            <h2 className="home-hero__title display">{current.title}</h2>
            <p className="home-hero__meta">
              {current.year && <span>{current.year}</span>}
              {current.votes > 0 && <span className="home-hero__rating">★ {fmtRating(current.rating)}</span>}
              {current.genres?.slice(0, 2).map((g) => <span key={g} className="home-hero__genre">{g}</span>)}
            </p>
            {current.overview && <p className="home-hero__overview">{current.overview}</p>}
          </div>
        ) : loading ? (
          <div className="home-hero__now is-loading" aria-hidden="true">
            <Skeleton w="140px" h={14} />
            <Skeleton w="min(420px, 80%)" h={44} />
            <Skeleton w="min(520px, 90%)" h={14} />
          </div>
        ) : null}

        <div className="home-hero__actions">
          <Link ref={primaryRef} to="/peliculas" className="btn btn-primary home-hero__cta">
            <span aria-hidden="true">🎬</span> Explorar películas
          </Link>
          <button type="button" className="btn btn-glass home-hero__ai" onClick={() => openAI()}>
            <span className="home-hero__ai-dot" aria-hidden="true" /> Pregúntale a CineVerso AI
          </button>
          {current && (
            <Link to={`/pelicula/${current.id}`} className="btn btn-ghost">
              Ver ficha <span aria-hidden="true">→</span>
            </Link>
          )}
        </div>
      </div>

      {n > 1 && (
        <div className="home-hero__nav" onMouseEnter={pauseOn} onMouseLeave={pauseOff} onKeyDown={onKeyDown}>
          {slides.map((m, i) => (
            <button
              key={m.id}
              type="button"
              className={`home-hero__dot ${i === idx ? 'is-active' : ''} ${i < idx ? 'is-done' : ''}`}
              onClick={() => go(i)}
              aria-label={`Diapositiva ${i + 1}: ${m.title}`}
              aria-current={i === idx ? 'true' : undefined}
            >
              {i === idx && !reduced
                ? <span key={`f-${idx}`} className="home-hero__dot-fill" style={{ animationDuration: `${SLIDE_MS}ms` }} onAnimationEnd={next} />
                : <span className="home-hero__dot-fill is-static" />}
            </button>
          ))}
        </div>
      )}

      <button type="button" className="home-hero__scroll" onClick={scrollDown} aria-label="Desplazarse al contenido">
        <span className="home-hero__mouse" aria-hidden="true"><span /></span>
        <span className="home-hero__scroll-label">Desliza</span>
      </button>
    </section>
  );
}

/* ───────────────────────── PRÓXIMOS ESTRENOS ───────────────────────── */
function Upcoming({ movies, loading, updatedAt }) {
  const track = useRef(null);
  if (!loading && !movies.length) return null;
  const scroll = (d) => { const el = track.current; el?.scrollBy({ left: d * el.clientWidth * 0.85, behavior: 'smooth' }); };
  return (
    <section className="home-upcoming">
      <div className="container">
        <Reveal className="home-upcoming__head">
          <div>
            <p className="eyebrow">Muy pronto en España</p>
            <h2 className="display home-upcoming__title">Próximos estrenos</h2>
            {!loading && <UpdatedAt iso={updatedAt || null} source="TMDB" />}
          </div>
          <div className="home-upcoming__controls">
            <button type="button" className="btn-icon row-arrow" onClick={() => scroll(-1)} aria-label="Anterior">‹</button>
            <button type="button" className="btn-icon row-arrow" onClick={() => scroll(1)} aria-label="Siguiente">›</button>
          </div>
        </Reveal>
      </div>
      <div className="home-upcoming__track" ref={track}>
        {loading
          ? Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="home-upcoming__item"><div className="movie-card size-md is-skeleton"><Skeleton h="100%" radius={16} /></div></div>
          ))
          : movies.map((m) => {
            const d = m.releaseDate ? new Date(m.releaseDate) : null;
            const valid = d && !Number.isNaN(d.getTime());
            return (
              <div key={m.id} className="home-upcoming__item">
                {valid && (
                  <time className="home-upcoming__date" dateTime={m.releaseDate} title={fmtDate(m.releaseDate)}>
                    <span className="home-upcoming__day">{d.toLocaleDateString('es-ES', { day: 'numeric' })}</span>
                    <span className="home-upcoming__month">{d.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '')}</span>
                  </time>
                )}
                <MovieCard movie={m} size="md" />
                <p className="home-upcoming__when">{valid ? `Estreno: ${fmtDate(m.releaseDate)}` : 'Fecha de estreno sin confirmar'}</p>
              </div>
            );
          })}
      </div>
    </section>
  );
}

/* ───────────────────────── CATEGORÍAS ───────────────────────── */
function CategoriesGrid({ covers }) {
  const cats = HOME_CATEGORIES.map((s) => CATEGORY_BY_SLUG[s]).filter(Boolean);
  return (
    <Section
      eyebrow="Colecciones con identidad propia"
      title="Explora por categorías"
      subtitle="Cada colección tiene su propio universo visual: colores, tipografía y ambiente."
      action={<Link to="/categorias" className="btn btn-ghost btn-sm">Ver las {CATEGORIES.length} categorías →</Link>}
      className="home-cats-section"
    >
      <div className="home-cats">
        {cats.map((cat, i) => (
          <Reveal key={cat.slug} delay={(i % 4) * 70} className="home-cats__cell">
            <CategoryTile cat={cat} cover={covers[cat.slug]} />
          </Reveal>
        ))}
      </div>
      <div className="home-cats__more">
        <Link to="/categorias" className="btn btn-glass">Ver las {CATEGORIES.length} categorías</Link>
      </div>
    </Section>
  );
}

function CategoryTile({ cat, cover }) {
  const onMove = (e) => {
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - r.left}px`);
    el.style.setProperty('--my', `${e.clientY - r.top}px`);
  };
  const t = cat.theme || {};
  return (
    <Link
      to={`/categoria/${cat.slug}`}
      className="home-cat"
      onPointerMove={onMove}
      style={{ '--c1': t.accent || '#ffb547', '--c2': t.accent2 || '#ff3d5a', '--c3': t.accent3 || '#7c5cff', '--cbg': t.bg || '#0b0b12' }}
    >
      {cover && <img className="home-cat__cover" src={cover} alt="" loading="lazy" decoding="async" />}
      <span className="home-cat__wash" aria-hidden="true" />
      <span className="home-cat__glow" aria-hidden="true" />
      <span className="home-cat__icon" aria-hidden="true">{cat.icon}</span>
      <span className="home-cat__body">
        <strong className="home-cat__name">{cat.name}</strong>
        <span className="home-cat__tagline">{cat.tagline}</span>
      </span>
      <span className="home-cat__go" aria-hidden="true">→</span>
    </Link>
  );
}

/* ───────────────────────── ¿QUÉ VEMOS HOY? ───────────────────────── */
function Tonight({ movies, loading }) {
  const posters = useMemo(() => movies.filter((m) => m.poster).slice(0, 5), [movies]);
  const [order, setOrder] = useState([]);
  const ctaRef = useMagnetic(0.25);

  useEffect(() => { setOrder(posters.map((_, i) => i)); }, [posters]);
  useEffect(() => {
    if (posters.length < 2 || prefersReducedMotion()) return undefined;
    const t = setInterval(() => {
      if (document.hidden) return;
      setOrder((o) => (o.length ? [...o.slice(1), o[0]] : o));
    }, 2600);
    return () => clearInterval(t);
  }, [posters]);

  return (
    <section className="home-tonight">
      <div className="container">
        <Reveal className="home-tonight__card">
          <span className="home-tonight__aurora" aria-hidden="true" />
          <div className="home-tonight__copy">
            <p className="eyebrow">Recomendador</p>
            <h2 className="display home-tonight__title">¿Qué vemos hoy?</h2>
            <p className="home-tonight__text">
              Dinos qué te apetece —género, década, duración o plataformas que tienes— y CineVerso te propone una película real del catálogo. ¿No te convence? Baraja otra vez.
            </p>
            <div className="home-tonight__actions">
              <Link ref={ctaRef} to="/recomendador" className="btn btn-primary">🎲 Encuéntrame una película</Link>
              <button type="button" className="btn btn-ghost" onClick={() => openAI('Recomiéndame una película para ver hoy')}>Pedírselo a la IA</button>
            </div>
          </div>
          <div className="home-tonight__stack" aria-hidden="true">
            {posters.length ? posters.map((m, i) => {
              const pos = order.indexOf(i);
              return (
                <img
                  key={m.id}
                  src={m.posterSmall || m.poster}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className={`home-tonight__poster ${pos === 0 ? 'is-top' : ''}`}
                  style={{ '--pos': pos < 0 ? i : pos, zIndex: 10 - (pos < 0 ? i : pos) }}
                />
              );
            }) : (
              <>
                {['🍿', '🎬', '🎲'].map((ic, i) => (
                  <span key={ic} className={`home-tonight__poster is-placeholder ${loading ? 'is-loading' : ''}`} style={{ '--pos': i, zIndex: 10 - i }}>
                    <span>{ic}</span>
                  </span>
                ))}
              </>
            )}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
