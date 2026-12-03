import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { store, useStore } from '../lib/store.js';
import { fmtRating, fmtVotes, fmtRuntime, fmtDate, prefersReducedMotion, isTouch } from '../lib/format.js';
import MovieRow from '../components/MovieRow.jsx';
import Section from '../components/Section.jsx';
import Reveal from '../components/Reveal.jsx';
import FavButton from '../components/FavButton.jsx';
import UpdatedAt from '../components/UpdatedAt.jsx';
import WatchProviders from '../components/WatchProviders.jsx';
import { ErrorState, EmptyState, Skeleton } from '../components/Feedback.jsx';
import '../styles/pages/detail.css';

const openAI = (q) => window.dispatchEvent(new CustomEvent('cv:ai-open', { detail: { q } }));
const openSearch = (q) => window.dispatchEvent(new CustomEvent('cv:search-open', { detail: { q } }));
const fmtMoney = (n) => (n > 0 ? new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n) : null);
const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const smallImg = (url, size = 'w300') => (url ? url.replace(/\/w1280\//, `/${size}/`) : url);

function useLockScroll(active) {
  useEffect(() => {
    if (!active) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [active]);
}

export default function MovieDetail() {
  const { id } = useParams();
  const [state, setState] = useState({ loading: true, error: null, data: null });
  const [trailerOpen, setTrailerOpen] = useState(false);
  const heroRef = useRef(null);
  const { seen } = useStore();

  const load = useCallback(() => {
    setState({ loading: true, error: null, data: null });
    api.movie(id)
      .then((data) => setState({ loading: false, error: null, data }))
      .catch((error) => setState({ loading: false, error, data: null }));
  }, [id]);
  useEffect(() => { load(); setTrailerOpen(false); }, [load]);

  const m = state.data;
  useEffect(() => {
    document.title = m ? `${m.title}${m.year ? ` (${m.year})` : ''} · CineVerso` : 'Película · CineVerso';
  }, [m]);

  // Parallax del fondo al hacer scroll
  useEffect(() => {
    const el = heroRef.current;
    if (!el || prefersReducedMotion()) return undefined;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => { raf = 0; el.style.setProperty('--sy', Math.min(window.scrollY, 1000).toFixed(1)); });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, [m?.id]);

  if (state.loading) return <DetailSkeleton />;
  if (state.error || !m) {
    return (
      <div className="detail detail--error container">
        <ErrorState error={state.error || { message: 'No se ha encontrado la película.' }} onRetry={load} />
        <p className="detail-back"><Link to="/peliculas" className="btn btn-ghost">← Volver al catálogo</Link></p>
      </div>
    );
  }

  const isSeen = seen.some((s) => s.id === m.id);
  const genres = m.genres || [];
  const directors = m.directors || [];
  const writers = m.writers || [];
  const cast = m.cast || [];
  const backdrops = m.images?.backdrops || [];
  const companies = m.productionCompanies || [];
  const hasOriginal = m.originalTitle && m.originalTitle !== m.title;

  return (
    <article className="detail">
      {/* ───────── HERO ───────── */}
      <header ref={heroRef} className="detail-hero">
        <div className="detail-hero__bg" aria-hidden="true">
          {m.backdrop ? <img src={m.backdrop} alt="" decoding="async" fetchpriority="high" /> : <span className="detail-hero__bg-fallback" />}
        </div>
        <div className="detail-hero__shade" aria-hidden="true" />
        <div className="container detail-hero__inner">
          <div className="detail-poster" style={{ viewTransitionName: `poster-${m.id}` }}>
            {m.poster ? <img src={m.poster} alt={`Póster de ${m.title}`} decoding="async" /> : <div className="detail-poster__empty"><span>🎬</span><small>Sin póster</small></div>}
          </div>
          <div className="detail-head">
            <div className="detail-badges">
              {m.certificationES && <span className="detail-cert" title="Calificación por edades en España">{m.certificationES}</span>}
              {m.inCinemasES && <span className="badge detail-badge-live"><span className="detail-live-dot" aria-hidden="true" /> En cines</span>}
              {m.status && m.status !== 'Released' && <span className="badge">{m.status === 'Post Production' ? 'Postproducción' : m.status === 'In Production' ? 'En producción' : m.status === 'Planned' ? 'Anunciada' : m.status}</span>}
            </div>
            <h1 className="detail-title display">{m.title}</h1>
            {hasOriginal && <p className="detail-original">Título original: <em>{m.originalTitle}</em></p>}
            <p className="detail-meta">
              {m.year && <span>{m.year}</span>}
              {m.releaseDate && <span>Estreno: {fmtDate(m.releaseDate)}</span>}
              {fmtRuntime(m.runtime) && <span>{fmtRuntime(m.runtime)}</span>}
              {m.countries?.length > 0 && <span>{m.countries.join(' · ')}</span>}
            </p>
            {genres.length > 0 && (
              <ul className="detail-genres" aria-label="Géneros">
                {genres.map((g) => <li key={g} className="chip">{g}</li>)}
              </ul>
            )}
            <div className="detail-score">
              <RatingRing value={m.rating} votes={m.votes} />
              <div>
                <p className="detail-score__label">Valoración TMDB</p>
                <p className="detail-score__votes">{m.votes > 0 ? `${fmtVotes(m.votes)} votos` : 'Sin votos todavía'}</p>
              </div>
            </div>
            {m.tagline && <p className="detail-tagline">«{m.tagline}»</p>}
            {m.overview ? <p className="detail-overview">{m.overview}</p> : <p className="detail-overview muted">No hay sinopsis disponible en español.</p>}
            {directors.length > 0 && (
              <p className="detail-crew-line">
                <span className="muted">Dirección: </span>
                {directors.map((d, i) => (
                  <React.Fragment key={d.id}>{i > 0 && ', '}<Link to={`/persona/${d.id}`}>{d.name}</Link></React.Fragment>
                ))}
              </p>
            )}
            <div className="detail-actions">
              <FavButton movie={m} withLabel />
              <button type="button" className={`btn ${isSeen ? 'btn-primary' : 'btn-glass'} detail-seen`} aria-pressed={isSeen} onClick={() => store.toggleSeen(m)}>
                <span aria-hidden="true">{isSeen ? '✓' : '👁'}</span> {isSeen ? 'Vista' : 'Marcar como vista'}
              </button>
              {m.trailer?.embedUrl && (
                <button type="button" className="btn btn-glass" onClick={() => setTrailerOpen(true)}>
                  <span aria-hidden="true">▶</span> Ver tráiler
                </button>
              )}
              <button type="button" className="btn btn-ghost" onClick={() => openAI(`¿Dónde puedo ver ${m.title}?`)}>
                <span aria-hidden="true">✦</span> Preguntar a la IA
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* ───────── FICHA TÉCNICA ───────── */}
      <section className="container detail-facts-wrap">
        <Reveal as="dl" className="detail-facts">
          {directors.length > 0 && <Fact label={directors.length > 1 ? 'Directores' : 'Director/a'}>{directors.map((d, i) => <React.Fragment key={d.id}>{i > 0 && ', '}<Link to={`/persona/${d.id}`}>{d.name}</Link></React.Fragment>)}</Fact>}
          {writers.length > 0 && <Fact label="Guion">{writers.slice(0, 6).map((w, i) => <React.Fragment key={`${w.id}-${i}`}>{i > 0 && ', '}<Link to={`/persona/${w.id}`}>{w.name}</Link>{w.job && w.job !== 'Screenplay' && w.job !== 'Writer' ? <small className="muted"> ({w.job})</small> : null}</React.Fragment>)}</Fact>}
          {m.releaseDate && <Fact label="Fecha de estreno">{fmtDate(m.releaseDate)}</Fact>}
          {fmtRuntime(m.runtime) && <Fact label="Duración">{fmtRuntime(m.runtime)}</Fact>}
          {m.certificationES && <Fact label="Calificación (España)">{m.certificationES}</Fact>}
          {m.countries?.length > 0 && <Fact label="País">{m.countries.join(', ')}</Fact>}
          {m.spokenLanguages?.length > 0 && <Fact label="Idiomas">{m.spokenLanguages.join(', ')}</Fact>}
          {fmtMoney(m.budget) && <Fact label="Presupuesto">{fmtMoney(m.budget)}</Fact>}
          {fmtMoney(m.revenue) && <Fact label="Recaudación">{fmtMoney(m.revenue)}</Fact>}
          {m.collection && <Fact label="Saga">{m.collection.name}</Fact>}
          {(m.homepage || m.imdbId) && (
            <Fact label="Enlaces">
              {m.homepage && <a href={m.homepage} target="_blank" rel="noopener noreferrer">Web oficial ↗</a>}
              {m.homepage && m.imdbId && ' · '}
              {m.imdbId && <a href={`https://www.imdb.com/title/${m.imdbId}/`} target="_blank" rel="noopener noreferrer">IMDb ↗</a>}
            </Fact>
          )}
        </Reveal>
        {companies.length > 0 && (
          <Reveal className="detail-companies" delay={80}>
            <p className="eyebrow">Producción</p>
            <ul>
              {companies.map((c) => (
                <li key={c.id} title={c.name}>
                  {c.logo ? <img src={c.logo} alt={c.name} loading="lazy" decoding="async" /> : <span>{c.name}</span>}
                </li>
              ))}
            </ul>
          </Reveal>
        )}
        {(m.keywords?.length > 0 || m.alternativeTitles?.length > 0) && (
          <Reveal className="detail-tags" delay={120}>
            {m.keywords?.length > 0 && (
              <div className="detail-keywords" aria-label="Palabras clave">
                {m.keywords.slice(0, 18).map((k) => (
                  <button key={k} type="button" className="chip detail-kw" onClick={() => openSearch(k)}>#{k}</button>
                ))}
              </div>
            )}
            {m.alternativeTitles?.length > 0 && (
              <p className="detail-alt"><span className="muted">También conocida como:</span> {m.alternativeTitles.slice(0, 8).join(' · ')}</p>
            )}
          </Reveal>
        )}
      </section>

      {/* ───────── REPARTO ───────── */}
      {cast.length > 0 && (
        <Section eyebrow="Intérpretes" title="Reparto" className="detail-section">
          <div className="detail-cast">
            {cast.map((p, i) => (
              <Link key={`${p.id}-${i}`} to={`/persona/${p.id}`} className="detail-person" style={{ '--i': i % 10 }}>
                <span className="detail-person__photo">
                  {p.photo ? <img src={p.photo} alt="" loading="lazy" decoding="async" /> : <span className="detail-person__initials" aria-hidden="true">{initials(p.name)}</span>}
                </span>
                <span className="detail-person__name">{p.name}</span>
                {p.character && <span className="detail-person__role">{p.character}</span>}
              </Link>
            ))}
          </div>
        </Section>
      )}

      {/* ───────── DÓNDE VER ───────── */}
      <Section eyebrow="Plataformas legales" title="¿Dónde ver?" id="donde-ver" className="detail-section">
        <Reveal><WatchProviders providers={m.providers} title={m.title} /></Reveal>
      </Section>

      {/* ───────── EN CINES ───────── */}
      <section className="container detail-cinema-wrap">
        {m.inCinemasES ? (
          <Reveal className="detail-cinema is-live">
            <span className="detail-cinema__icon" aria-hidden="true">🎟️</span>
            <div>
              <p className="detail-cinema__title display">En cartelera en España</p>
              <p className="muted">Según TMDB, «{m.title}» se proyecta ahora mismo en cines españoles. Busca tu cine más cercano y consulta su web oficial.</p>
            </div>
            <Link to="/cines" className="btn btn-primary">Buscar cines cerca</Link>
          </Reveal>
        ) : (
          <Reveal className="detail-cinema">
            <span className="detail-cinema__icon" aria-hidden="true">🎞️</span>
            <p className="muted">Según los datos de TMDB, esta película no figura ahora mismo en la cartelera española. <Link to="/cines">Ver cines de España</Link></p>
          </Reveal>
        )}
      </section>

      {/* ───────── GALERÍA ───────── */}
      {backdrops.length > 0 && (
        <Section eyebrow="Fotogramas" title="Galería" className="detail-section">
          <Gallery images={backdrops.slice(0, 16)} title={m.title} />
        </Section>
      )}

      {/* ───────── RESEÑAS ───────── */}
      <Reviews movieId={m.id} title={m.title} />

      {/* ───────── RELACIONADAS ───────── */}
      <div className="detail-related">
        <MovieRow eyebrow="Recomendaciones" title="Más como esta" movies={m.recommendations || []} />
        <MovieRow eyebrow="Por temática" title="Similares" movies={m.similar || []} />
      </div>

      <div className="container detail-source">
        <UpdatedAt iso={m.updatedAt} source={m.source || 'TMDB'} />
      </div>

      {trailerOpen && m.trailer?.embedUrl && <TrailerModal trailer={m.trailer} title={m.title} onClose={() => setTrailerOpen(false)} />}
    </article>
  );
}

function Fact({ label, children }) {
  return (
    <div className="detail-fact">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function RatingRing({ value, votes }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const v = Number(value) || 0;
  const pct = votes > 0 ? Math.max(0, Math.min(1, v / 10)) : 0;
  const tone = v >= 7.5 ? 'high' : v >= 6 ? 'mid' : 'low';
  return (
    <div
      className={`detail-ring detail-ring--${tone}`}
      style={{ '--c': `${c}px`, '--off': `${c * (1 - pct)}px` }}
      role="img"
      aria-label={votes > 0 ? `Valoración media ${fmtRating(v)} sobre 10` : 'Sin valoraciones'}
    >
      <svg viewBox="0 0 80 80" aria-hidden="true">
        <circle className="detail-ring__track" cx="40" cy="40" r={r} />
        <circle className="detail-ring__bar" cx="40" cy="40" r={r} />
      </svg>
      <span className="detail-ring__value">{votes > 0 ? fmtRating(v) : '–'}</span>
    </div>
  );
}

/* ───────── Tráiler ───────── */
function TrailerModal({ trailer, title, onClose }) {
  const closeRef = useRef(null);
  useLockScroll(true);
  useEffect(() => {
    const prevFocus = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); prevFocus?.focus?.(); };
  }, [onClose]);
  const src = `${trailer.embedUrl}${trailer.embedUrl.includes('?') ? '&' : '?'}autoplay=1`;
  return createPortal(
    <div className="detail-modal" role="dialog" aria-modal="true" aria-label={`Tráiler de ${title}`} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="detail-modal__box">
        <div className="detail-modal__bar">
          <p className="detail-modal__caption">{trailer.name || `Tráiler de ${title}`}{trailer.site ? ` · ${trailer.site}` : ''}</p>
          <button ref={closeRef} type="button" className="btn-icon detail-modal__close" onClick={onClose} aria-label="Cerrar tráiler">✕</button>
        </div>
        <div className="detail-modal__frame">
          <iframe src={src} title={trailer.name || `Tráiler de ${title}`} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
        </div>
      </div>
    </div>,
    document.body,
  );
}

/* ───────── Galería ───────── */
function Gallery({ images, title }) {
  const [i, setI] = useState(0);
  const [visited, setVisited] = useState(() => new Set([0]));
  const [lightbox, setLightbox] = useState(false);
  const stageRef = useRef(null);
  const thumbsRef = useRef(null);
  const n = images.length;
  const go = useCallback((d) => setI((x) => (x + d + n) % n), [n]);

  useEffect(() => { setVisited((s) => (s.has(i) ? s : new Set([...s, i]))); }, [i]);
  useEffect(() => {
    const strip = thumbsRef.current;
    const el = strip?.children[i];
    if (!strip || !el) return;
    const left = el.offsetLeft - strip.clientWidth / 2 + el.clientWidth / 2;
    strip.scrollTo({ left, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [i]);

  const onKey = (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setLightbox(true); }
  };
  const onMove = (e) => {
    if (isTouch() || prefersReducedMotion()) return;
    const el = stageRef.current; if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--gx', (((e.clientX - r.left) / r.width) - 0.5).toFixed(3));
    el.style.setProperty('--gy', (((e.clientY - r.top) / r.height) - 0.5).toFixed(3));
  };
  const onLeave = () => { const el = stageRef.current; if (el) { el.style.setProperty('--gx', '0'); el.style.setProperty('--gy', '0'); } };
  const touch = useSwipe(go);

  return (
    <div className="detail-gallery">
      <div
        ref={stageRef}
        className="detail-gallery__stage"
        tabIndex={0}
        role="group"
        aria-roledescription="galería"
        aria-label={`Fotograma ${i + 1} de ${n} de ${title}. Usa las flechas para navegar e Intro para ampliar.`}
        onKeyDown={onKey}
        onPointerMove={onMove}
        onPointerLeave={onLeave}
        onClick={() => setLightbox(true)}
        {...touch}
      >
        {images.map((src, k) => (
          <div key={src} className={`detail-gallery__frame ${k === i ? 'is-active' : ''}`} aria-hidden={k !== i}>
            {visited.has(k) && <img src={src} alt={k === i ? `Fotograma ${k + 1} de ${title}` : ''} decoding="async" />}
          </div>
        ))}
        <span className="detail-gallery__zoom" aria-hidden="true">⤢ Ampliar</span>
        <span className="detail-gallery__counter">{i + 1} / {n}</span>
        {n > 1 && (
          <>
            <button type="button" className="btn-icon detail-gallery__arrow is-prev" onClick={(e) => { e.stopPropagation(); go(-1); }} aria-label="Fotograma anterior">‹</button>
            <button type="button" className="btn-icon detail-gallery__arrow is-next" onClick={(e) => { e.stopPropagation(); go(1); }} aria-label="Fotograma siguiente">›</button>
          </>
        )}
      </div>
      {n > 1 && (
        <div className="detail-gallery__thumbs" ref={thumbsRef}>
          {images.map((src, k) => (
            <button key={src} type="button" className={`detail-gallery__thumb ${k === i ? 'is-active' : ''}`} onClick={() => setI(k)} aria-label={`Ver fotograma ${k + 1}`} aria-current={k === i ? 'true' : undefined}>
              <img src={smallImg(src)} alt="" loading="lazy" decoding="async" />
            </button>
          ))}
        </div>
      )}
      {lightbox && <Lightbox images={images} index={i} setIndex={setI} title={title} onClose={() => setLightbox(false)} />}
    </div>
  );
}

function useSwipe(go) {
  const start = useRef(null);
  return {
    onTouchStart: (e) => { start.current = e.touches[0]?.clientX ?? null; },
    onTouchEnd: (e) => {
      if (start.current == null) return;
      const dx = (e.changedTouches[0]?.clientX ?? start.current) - start.current;
      start.current = null;
      if (Math.abs(dx) > 45) { e.preventDefault(); go(dx < 0 ? 1 : -1); }
    },
  };
}

function Lightbox({ images, index, setIndex, title, onClose }) {
  const n = images.length;
  const closeRef = useRef(null);
  const go = useCallback((d) => setIndex((x) => (x + d + n) % n), [n, setIndex]);
  const touch = useSwipe(go);
  useLockScroll(true);
  useEffect(() => {
    const prevFocus = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); prevFocus?.focus?.(); };
  }, [go, onClose]);
  return createPortal(
    <div className="detail-lightbox" role="dialog" aria-modal="true" aria-label={`Galería de ${title}`} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} {...touch}>
      <button ref={closeRef} type="button" className="btn-icon detail-lightbox__close" onClick={onClose} aria-label="Cerrar galería">✕</button>
      <img key={images[index]} className="detail-lightbox__img" src={images[index]} alt={`Fotograma ${index + 1} de ${title}`} decoding="async" />
      <p className="detail-lightbox__counter">{index + 1} / {n}</p>
      {n > 1 && (
        <>
          <button type="button" className="btn-icon detail-lightbox__arrow is-prev" onClick={() => go(-1)} aria-label="Anterior">‹</button>
          <button type="button" className="btn-icon detail-lightbox__arrow is-next" onClick={() => go(1)} aria-label="Siguiente">›</button>
        </>
      )}
    </div>,
    document.body,
  );
}

/* ───────── Reseñas y comunidad ───────── */
const REPORT_REASONS = [
  ['spam', 'Spam o publicidad'],
  ['ofensivo', 'Lenguaje ofensivo'],
  ['spoiler', 'Spoilers sin aviso'],
  ['otro', 'Otro motivo'],
];

function Reviews({ movieId, title }) {
  const [state, setState] = useState({ loading: true, error: null, data: null });
  const [comments, setComments] = useState([]);
  const load = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: null }));
    api.reviews(movieId)
      .then((data) => { setState({ loading: false, error: null, data }); setComments((data.community || []).filter((c) => !c.status || c.status === 'visible')); })
      .catch((error) => setState({ loading: false, error, data: null }));
  }, [movieId]);
  useEffect(() => { load(); }, [load]);

  const { loading, error, data } = state;
  const stats = data?.stats || {};
  const external = data?.external || [];
  const localCount = comments.length;
  const localAvg = useMemo(() => {
    const rated = comments.filter((c) => c.rating);
    return rated.length ? rated.reduce((a, c) => a + c.rating, 0) / rated.length : null;
  }, [comments]);
  const communityAvg = stats.communityAverage ?? localAvg;
  const communityCount = Math.max(stats.communityCount || 0, localCount);

  return (
    <Section eyebrow="Críticas y opiniones" title="Reseñas" id="resenas" className="detail-section detail-reviews">
      <Reveal className="detail-stats">
        <div className="detail-stat">
          <p className="detail-stat__label">Media en TMDB</p>
          <p className="detail-stat__value">{stats.tmdbVotes > 0 ? fmtRating(stats.tmdbAverage) : '–'}<small>/10</small></p>
          <p className="detail-stat__sub">{stats.tmdbVotes > 0 ? `${fmtVotes(stats.tmdbVotes)} votos` : 'Sin votos registrados'}</p>
        </div>
        <div className="detail-stat is-community">
          <p className="detail-stat__label">Comunidad CineVerso</p>
          <p className="detail-stat__value">{communityAvg ? fmtRating(communityAvg) : '–'}<small>/10</small></p>
          <p className="detail-stat__sub">{communityCount > 0 ? `${communityCount} opinión${communityCount === 1 ? '' : 'es'}` : 'Aún sin opiniones'}</p>
        </div>
      </Reveal>

      <div className="detail-reviews__external">
        <h3 className="detail-sub">Reseñas externas <span className="detail-source-tag">Fuente: TMDB</span></h3>
        {loading ? (
          <div className="detail-review-grid">{[0, 1].map((k) => <div key={k} className="detail-review is-skeleton"><Skeleton h={14} w="40%" /><Skeleton h={12} /><Skeleton h={12} /><Skeleton h={12} w="70%" /></div>)}</div>
        ) : error ? (
          <ErrorState error={error} onRetry={load} compact />
        ) : external.length === 0 ? (
          <p className="muted detail-none">TMDB no tiene reseñas publicadas para esta película.</p>
        ) : (
          <div className="detail-review-grid">
            {external.map((r, k) => (
              <Reveal as="article" key={r.id} className="detail-review" delay={(k % 2) * 80}>
                <header className="detail-review__head">
                  <span className="detail-review__avatar">
                    {r.avatar ? <img src={r.avatar} alt="" loading="lazy" decoding="async" /> : <span aria-hidden="true">{initials(r.author || r.username)}</span>}
                  </span>
                  <div>
                    <p className="detail-review__author">{r.author || r.username}</p>
                    <p className="detail-review__date">{fmtDate(r.date)}{r.language ? ` · ${r.language.toUpperCase()}` : ''}</p>
                  </div>
                  {r.rating != null && <span className="detail-review__rating">★ {fmtRating(r.rating)}</span>}
                </header>
                <p className="detail-review__text">{r.excerpt}</p>
                <footer className="detail-review__foot">
                  <span className="detail-source-tag">Fuente: TMDB</span>
                  {r.url && <a href={r.url} target="_blank" rel="noopener noreferrer">Leer reseña completa en TMDB ↗</a>}
                </footer>
              </Reveal>
            ))}
          </div>
        )}
      </div>

      <div className="detail-community">
        <h3 className="detail-sub">Opiniones de la comunidad CineVerso</h3>
        <p className="muted detail-community__intro">Opiniones escritas por usuarios de CineVerso. Se moderan: cualquier persona puede denunciar un comentario inapropiado.</p>
        <div className="detail-community__grid">
          <CommentForm movieId={movieId} title={title} onPosted={(c) => { if (!c.status || c.status === 'visible') setComments((list) => [c, ...list]); }} />
          <div className="detail-comments">
            {loading ? (
              <Skeleton h={80} radius={14} />
            ) : error && !comments.length ? (
              <p className="muted detail-none">No se pudieron cargar las opiniones de la comunidad.</p>
            ) : comments.length === 0 ? (
              <EmptyState icon="💬" title="Sé la primera persona en opinar" text={`Todavía no hay opiniones sobre «${title}».`} />
            ) : (
              <ul className="detail-comment-list">
                {comments.map((c) => <CommentItem key={c.id} comment={c} onHidden={(cid) => setComments((list) => list.filter((x) => x.id !== cid))} />)}
              </ul>
            )}
          </div>
        </div>
      </div>
    </Section>
  );
}

function CommentForm({ movieId, title, onPosted }) {
  const [form, setForm] = useState({ author: '', rating: 7, rated: true, text: '', website: '' });
  const [status, setStatus] = useState({ sending: false, error: null, ok: null });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const author = form.author.trim();
    const text = form.text.trim();
    if (author.length < 2) return setStatus({ sending: false, error: 'Escribe tu nombre o alias (mínimo 2 caracteres).', ok: null });
    if (text.length < 10) return setStatus({ sending: false, error: 'La opinión debe tener al menos 10 caracteres.', ok: null });
    setStatus({ sending: true, error: null, ok: null });
    try {
      const c = await api.comment(movieId, { author, rating: form.rated ? Number(form.rating) : null, text, website: form.website });
      onPosted?.(c);
      setForm((f) => ({ ...f, text: '' }));
      setStatus({ sending: false, error: null, ok: c?.status && c.status !== 'visible' ? 'Gracias. Tu opinión queda pendiente de revisión.' : '¡Gracias! Tu opinión se ha publicado.' });
    } catch (err) {
      setStatus({ sending: false, error: err.message || 'No se pudo enviar tu opinión. Inténtalo de nuevo.', ok: null });
    }
  };

  return (
    <form className="detail-form glass" onSubmit={submit} noValidate>
      <p className="detail-form__title">¿Qué te pareció «{title}»?</p>
      <label className="detail-field">
        <span>Nombre o alias</span>
        <input className="input" name="author" value={form.author} onChange={set('author')} maxLength={60} autoComplete="nickname" required />
      </label>
      <div className="detail-field">
        <span className="detail-field__row">
          <label htmlFor="cv-rating">Tu puntuación</label>
          <output htmlFor="cv-rating" className="detail-form__score">{form.rated ? `${form.rating}/10` : 'Sin puntuar'}</output>
        </span>
        <input id="cv-rating" type="range" min="1" max="10" step="1" value={form.rating} onChange={set('rating')} disabled={!form.rated} className="detail-range" style={{ '--p': `${((form.rating - 1) / 9) * 100}%` }} />
        <label className="detail-check"><input type="checkbox" checked={!form.rated} onChange={(e) => setForm((f) => ({ ...f, rated: !e.target.checked }))} /> Prefiero no puntuar</label>
      </div>
      <label className="detail-field">
        <span>Tu opinión</span>
        <textarea className="input" name="text" rows={4} value={form.text} onChange={set('text')} maxLength={2000} required placeholder="Sin spoilers, por favor 🙂" />
        <small className="muted detail-form__count">{form.text.length}/2000</small>
      </label>
      {/* Honeypot anti-spam: debe quedar vacío */}
      <div className="detail-hp" aria-hidden="true">
        <label>Web <input type="text" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} /></label>
      </div>
      {status.error && <p className="detail-form__msg is-error" role="alert">{status.error}</p>}
      {status.ok && <p className="detail-form__msg is-ok" role="status">{status.ok}</p>}
      <button type="submit" className="btn btn-primary" disabled={status.sending}>{status.sending ? 'Enviando…' : 'Publicar opinión'}</button>
    </form>
  );
}

function CommentItem({ comment, onHidden }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(REPORT_REASONS[0][0]);
  const [st, setSt] = useState({ sending: false, msg: null, error: null, done: false });
  const report = async () => {
    setSt({ sending: true, msg: null, error: null, done: false });
    try {
      const res = await api.report(comment.id, reason);
      setSt({ sending: false, msg: res?.status === 'flagged' || res?.status === 'hidden' ? 'Denuncia recibida. El comentario queda oculto a la espera de moderación.' : 'Denuncia enviada. Gracias por ayudarnos a moderar.', error: null, done: true });
      setOpen(false);
      if (res?.status === 'flagged' || res?.status === 'hidden') setTimeout(() => onHidden?.(comment.id), 2200);
    } catch (err) {
      setSt({ sending: false, msg: null, error: err.message || 'No se pudo enviar la denuncia.', done: false });
    }
  };
  return (
    <li className="detail-comment">
      <header className="detail-comment__head">
        <span className="detail-comment__avatar" aria-hidden="true">{initials(comment.author)}</span>
        <div>
          <p className="detail-comment__author">{comment.author}</p>
          <p className="detail-comment__date">{fmtDate(comment.createdAt, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
        </div>
        {comment.rating != null && <span className="detail-review__rating">★ {comment.rating}/10</span>}
      </header>
      <p className="detail-comment__text">{comment.text}</p>
      <div className="detail-comment__foot">
        {!st.done && !open && <button type="button" className="detail-report" onClick={() => setOpen(true)}>⚑ Denunciar</button>}
        {open && (
          <div className="detail-report-box">
            <label className="sr-only" htmlFor={`reason-${comment.id}`}>Motivo de la denuncia</label>
            <select id={`reason-${comment.id}`} className="select" value={reason} onChange={(e) => setReason(e.target.value)}>
              {REPORT_REASONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <button type="button" className="btn btn-sm btn-primary" onClick={report} disabled={st.sending}>{st.sending ? 'Enviando…' : 'Enviar denuncia'}</button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen(false)}>Cancelar</button>
          </div>
        )}
        {st.msg && <p className="detail-form__msg is-ok" role="status">{st.msg}</p>}
        {st.error && <p className="detail-form__msg is-error" role="alert">{st.error}</p>}
      </div>
    </li>
  );
}

/* ───────── Esqueleto de carga ───────── */
function DetailSkeleton() {
  return (
    <div className="detail detail--loading" aria-busy="true" aria-label="Cargando película">
      <div className="detail-hero is-skeleton">
        <div className="container detail-hero__inner">
          <div className="detail-poster"><Skeleton h="100%" radius={18} /></div>
          <div className="detail-head">
            <Skeleton w="90px" h={22} radius={999} />
            <Skeleton w="min(560px, 90%)" h={56} />
            <Skeleton w="50%" h={16} />
            <div style={{ display: 'flex', gap: 8 }}><Skeleton w="80px" h={32} radius={999} /><Skeleton w="90px" h={32} radius={999} /><Skeleton w="70px" h={32} radius={999} /></div>
            <Skeleton w="100%" h={14} /><Skeleton w="95%" h={14} /><Skeleton w="70%" h={14} />
            <div style={{ display: 'flex', gap: 10 }}><Skeleton w="140px" h={46} radius={999} /><Skeleton w="170px" h={46} radius={999} /></div>
          </div>
        </div>
      </div>
    </div>
  );
}
