import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { TMDB_GENRES } from '@shared/categories.js';
import { api } from '../lib/api.js';
import { store, useStore } from '../lib/store.js';
import { fmtRating, prefersReducedMotion } from '../lib/format.js';
import MovieRow from '../components/MovieRow.jsx';
import FavButton from '../components/FavButton.jsx';
import { ErrorState, EmptyState, Skeleton } from '../components/Feedback.jsx';
import '../styles/pages/recommender.css';

const DECADES = [1970, 1980, 1990, 2000, 2010, 2020];
const DURATIONS = [{ v: null, l: 'Cualquiera' }, { v: 90, l: '< 90 min' }, { v: 120, l: '< 120 min' }, { v: 150, l: '< 150 min' }];
const GENRES = Object.entries(TMDB_GENRES).filter(([id]) => id !== '10770').map(([id, name]) => ({ id: Number(id), name }));
const toggle = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

export default function Recommender() {
  const { seen, favorites } = useStore();
  const [genres, setGenres] = useState([]);
  const [decades, setDecades] = useState([]);
  const [runtimeMax, setRuntimeMax] = useState(null);
  const [minRating, setMinRating] = useState(6);
  const [providers, setProviders] = useState([]);
  const [excludeSeen, setExcludeSeen] = useState(true);
  const [excludeFavs, setExcludeFavs] = useState(false);
  const [platforms, setPlatforms] = useState({ status: 'loading', list: [], error: null });
  const [res, setRes] = useState({ status: 'idle', pick: null, results: [], related: [], error: null });
  const [phase, setPhase] = useState('idle'); // idle | shuffle | reveal
  const [reel, setReel] = useState([]);
  const [aiText, setAiText] = useState('');
  const lastParams = useRef(null);
  const shown = useRef([]);
  const resultRef = useRef(null);

  useEffect(() => { document.title = '¿Qué vemos hoy? · CineVerso'; }, []);
  useEffect(() => {
    api.platforms().then((list) => setPlatforms({ status: 'ready', list: Array.isArray(list) ? list : [], error: null }))
      .catch((error) => setPlatforms({ status: 'error', list: [], error }));
  }, []);

  const exclusions = (extra = []) => [...new Set([
    ...(excludeSeen ? seen.map((m) => m.id) : []),
    ...(excludeFavs ? favorites.map((m) => m.id) : []),
    ...shown.current, ...extra,
  ])].slice(-120);

  const run = async (params) => {
    lastParams.current = params;
    setRes((r) => ({ ...r, status: 'loading', error: null }));
    setPhase('idle');
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' }));
    try {
      const data = await api.recommend({ ...params, seed: Math.floor(Math.random() * 1e9) });
      const pick = data?.pick || null;
      const results = (data?.results || []).filter((m) => m.id !== pick?.id);
      setRes({ status: 'done', pick, results, related: data?.related || [], error: null });
      if (pick) {
        shown.current = [...shown.current, pick.id].slice(-50);
        const pool = [...results, ...(data?.related || [])].filter((m) => m.poster && m.id !== pick.id);
        if (!prefersReducedMotion() && pick.poster && pool.length >= 3) {
          const strip = Array.from({ length: 14 }, (_, i) => pool[i % pool.length]);
          setReel([...strip, pick]);
          setPhase('shuffle');
        } else setPhase('reveal');
      }
    } catch (error) {
      setRes({ status: 'error', pick: null, results: [], related: [], error });
    }
  };

  const recommend = () => run({ genres, decades, runtimeMax: runtimeMax || undefined, minRating: minRating || undefined, providers, exclude: exclusions() });
  const surprise = () => run({ exclude: exclusions() });
  const another = (extra = []) => run({ ...(lastParams.current || {}), exclude: exclusions(extra) });
  const markSeen = () => {
    const p = res.pick; if (!p) return;
    if (!store.isSeen(p.id)) store.toggleSeen(p);
    another([p.id]);
  };
  const askAI = (e) => {
    e.preventDefault();
    const q = aiText.trim(); if (!q) return;
    window.dispatchEvent(new CustomEvent('cv:ai-open', { detail: { q } }));
  };

  const pick = res.pick;
  const activeCount = genres.length + decades.length + (runtimeMax ? 1 : 0) + providers.length + (minRating ? 1 : 0);
  const reelStyle = useMemo(() => ({ '--n': Math.max(0, reel.length - 1) }), [reel]);

  return (
    <div className="rec-page">
      <header className="rec-hero container">
        <p className="eyebrow">Recomendador</p>
        <h1 className="display rec-title">¿Qué vemos <span>hoy?</span></h1>
        <p className="rec-sub muted">Ajusta tus gustos o deja que el azar decida. Solo te proponemos películas reales del catálogo de TMDB.</p>
      </header>

      <section className="container rec-panel glass" aria-label="Filtros del recomendador">
        <div className="rec-block">
          <h2 className="rec-label">Géneros</h2>
          <div className="rec-chips">
            {GENRES.map((g) => (
              <button key={g.id} type="button" className={`chip ${genres.includes(g.id) ? 'is-active' : ''}`} aria-pressed={genres.includes(g.id)} onClick={() => setGenres((a) => toggle(a, g.id))}>{g.name}</button>
            ))}
          </div>
        </div>
        <div className="rec-grid">
          <div className="rec-block">
            <h2 className="rec-label">Décadas</h2>
            <div className="rec-chips">
              {DECADES.map((d) => (
                <button key={d} type="button" className={`chip ${decades.includes(d) ? 'is-active' : ''}`} aria-pressed={decades.includes(d)} onClick={() => setDecades((a) => toggle(a, d))}>{`${String(d).slice(2)}s`}</button>
              ))}
            </div>
          </div>
          <div className="rec-block">
            <h2 className="rec-label">Duración</h2>
            <div className="rec-chips">
              {DURATIONS.map((o) => (
                <button key={o.l} type="button" className={`chip ${runtimeMax === o.v ? 'is-active' : ''}`} aria-pressed={runtimeMax === o.v} onClick={() => setRuntimeMax(o.v)}>{o.l}</button>
              ))}
            </div>
          </div>
          <div className="rec-block">
            <h2 className="rec-label"><label htmlFor="rec-rating">Nota mínima: <strong>{minRating ? fmtRating(minRating) : 'cualquiera'}</strong></label></h2>
            <input id="rec-rating" className="rec-range" type="range" min="0" max="9" step="0.5" value={minRating} onChange={(e) => setMinRating(Number(e.target.value))} style={{ '--v': `${(minRating / 9) * 100}%` }} />
          </div>
        </div>
        <div className="rec-block">
          <h2 className="rec-label">Plataformas en España</h2>
          {platforms.status === 'loading' && <div className="rec-chips">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} w={56} h={56} radius={14} />)}</div>}
          {platforms.status === 'error' && <p className="muted rec-small">No se pudieron cargar las plataformas ({platforms.error?.message}). Puedes recomendar sin este filtro.</p>}
          {platforms.status === 'ready' && (
            <div className="rec-platforms">
              {platforms.list.map((p) => (
                <button key={p.id} type="button" className={`rec-platform ${providers.includes(p.id) ? 'is-active' : ''}`} aria-pressed={providers.includes(p.id)} title={p.name} onClick={() => setProviders((a) => toggle(a, p.id))}>
                  {p.logo ? <img src={p.logo} alt={p.name} loading="lazy" decoding="async" /> : <span>{p.name}</span>}
                </button>
              ))}
              {!platforms.list.length && <p className="muted rec-small">Sin datos de plataformas ahora mismo.</p>}
            </div>
          )}
        </div>
        <div className="rec-actions">
          <label className="rec-switch"><input type="checkbox" checked={excludeSeen} onChange={(e) => setExcludeSeen(e.target.checked)} /><span /> Excluir las que ya he visto ({seen.length})</label>
          <label className="rec-switch"><input type="checkbox" checked={excludeFavs} onChange={(e) => setExcludeFavs(e.target.checked)} /><span /> Excluir mis favoritas ({favorites.length})</label>
          <div className="rec-buttons">
            <button type="button" className="btn btn-primary rec-go" onClick={recommend} disabled={res.status === 'loading'}>🎬 Recomiéndame{activeCount ? ` (${activeCount})` : ''}</button>
            <button type="button" className="btn btn-glass" onClick={surprise} disabled={res.status === 'loading'}>🎲 ¡Sorpréndeme!</button>
          </div>
        </div>
      </section>

      <section className="container rec-result" ref={resultRef} aria-live="polite">
        {res.status === 'loading' && (
          <div className="rec-loading"><div className="rec-spinner" aria-hidden="true" /><p className="muted">Buscando tu película…</p></div>
        )}
        {res.status === 'error' && <ErrorState error={res.error} onRetry={() => run(lastParams.current || {})} />}
        {res.status === 'done' && !pick && (
          <EmptyState icon="🔍" title="No hay coincidencias con esos filtros" text="Prueba a quitar alguna plataforma o década, o baja la nota mínima." action={<button type="button" className="btn btn-primary" onClick={surprise}>¡Sorpréndeme!</button>} />
        )}
        {res.status === 'done' && pick && phase === 'shuffle' && (
          <div className="rec-slot" aria-label="Eligiendo película">
            <div className="rec-reel" style={reelStyle} onAnimationEnd={() => setPhase('reveal')}>
              {reel.map((m, i) => <img key={`${m.id}-${i}`} src={m.poster} alt="" decoding="async" />)}
            </div>
          </div>
        )}
        {res.status === 'done' && pick && phase === 'reveal' && (
          <article className="rec-pick">
            {pick.backdrop && <img className="rec-pick-bg" src={pick.backdrop} alt="" decoding="async" />}
            <div className="rec-pick-inner">
              <div className="rec-pick-poster">{pick.poster ? <img src={pick.poster} alt={`Póster de ${pick.title}`} decoding="async" /> : <span>{pick.title}</span>}</div>
              <div className="rec-pick-text">
                <p className="eyebrow">Tu película de hoy</p>
                <h2 className="rec-pick-title display">{pick.title}</h2>
                <p className="rec-pick-meta">
                  {pick.year && <span>{pick.year}</span>}
                  <span className="rec-star">★ {fmtRating(pick.rating)}</span>
                  {pick.genres?.slice(0, 3).map((g) => <span key={g}>{g}</span>)}
                </p>
                {pick.overview ? <p className="rec-pick-overview">{pick.overview}</p> : <p className="muted">Sin sinopsis disponible en español.</p>}
                <div className="rec-pick-actions">
                  <Link to={`/pelicula/${pick.id}`} className="btn btn-primary">Ver ficha</Link>
                  <FavButton movie={pick} withLabel />
                  <button type="button" className="btn btn-ghost" onClick={markSeen}>👁 Ya la he visto</button>
                  <button type="button" className="btn btn-glass" onClick={() => another([pick.id])}>↻ Otra</button>
                </div>
              </div>
            </div>
          </article>
        )}
      </section>

      {res.status === 'done' && pick && phase === 'reveal' && (
        <div className="rec-rows">
          {res.results.length > 0 && <MovieRow title="También te puede gustar" movies={res.results} />}
          {res.related.length > 0 && <MovieRow title="Relacionadas" movies={res.related} />}
        </div>
      )}

      <section className="container rec-ai">
        <form onSubmit={askAI} className="rec-ai-card glass">
          <div>
            <p className="eyebrow">CineVerso AI</p>
            <h2 className="rec-ai-title">Pídeselo a la IA</h2>
            <p className="muted rec-small">Describe lo que te apetece con tus palabras.</p>
          </div>
          <textarea className="input rec-ai-text" rows={3} value={aiText} onChange={(e) => setAiText(e.target.value)} placeholder="Ej.: ciencia ficción de los 90, menos de dos horas y que esté en Netflix" />
          <button type="submit" className="btn btn-primary" disabled={!aiText.trim()}>✨ Pídeselo a la IA</button>
        </form>
      </section>
    </div>
  );
}
