import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { TMDB_GENRES } from '@shared/categories.js';
import MovieGrid from '../components/MovieGrid.jsx';
import WatchProviders from '../components/WatchProviders.jsx';
import { ErrorState, EmptyState, Skeleton } from '../components/Feedback.jsx';
import { fmtRating } from '../lib/format.js';
import '../styles/pages/where.css';

const MONETIZATION = [['flatrate', 'Suscripción'], ['rent', 'Alquiler'], ['buy', 'Compra'], ['free', 'Gratis'], ['ads', 'Con anuncios']];
const GENRES = Object.entries(TMDB_GENRES).filter(([id]) => id !== '10770').map(([id, name]) => ({ id: Number(id), name }));

function PlatformResults({ provider, monetization, genre }) {
  const [state, setState] = useState({ items: [], page: 0, totalPages: 1, total: 0, loading: true, error: null });
  const load = (page, reset) => {
    setState((s) => ({ ...s, loading: true, error: null, ...(reset ? { items: [] } : {}) }));
    api.discover({ providers: [provider.id], monetization, genres: genre ? [genre] : undefined, sort: 'popularity', page })
      .then((d) => setState((s) => ({ items: reset ? d.results : [...s.items, ...d.results.filter((m) => !s.items.some((x) => x.id === m.id))], page: d.page, totalPages: d.totalPages, total: d.totalResults, loading: false, error: null })))
      .catch((error) => setState((s) => ({ ...s, loading: false, error })));
  };
  useEffect(() => { load(1, true); }, [provider.id, monetization, genre]);
  if (state.error && !state.items.length) return <ErrorState error={state.error} onRetry={() => load(1, true)} />;
  return (
    <>
      <p className="where-count muted">{state.loading && !state.items.length ? 'Consultando disponibilidad en España…' : `${state.total.toLocaleString('es-ES')} películas disponibles en ${provider.name} (${MONETIZATION.find(([v]) => v === monetization)?.[1].toLowerCase()})`}</p>
      {!state.loading && !state.items.length ? (
        <EmptyState icon="📭" title="Sin resultados" text={`TMDB/JustWatch no registra películas de ${provider.name} con esta modalidad en España.`} />
      ) : <MovieGrid movies={state.items} loading={state.loading} skeleton={state.items.length ? 6 : 12} />}
      {state.page < Math.min(state.totalPages, 500) && !state.loading && state.items.length > 0 && (
        <div className="where-more"><button className="btn btn-ghost" onClick={() => load(state.page + 1)}>Cargar más</button></div>
      )}
    </>
  );
}

function MovieLookup() {
  const [q, setQ] = useState('');
  const [results, setResults] = useState(null);
  const [picked, setPicked] = useState(null);
  const [prov, setProv] = useState({ loading: false, data: null, error: null });
  const ctrl = useRef(null);
  const search = (e) => {
    e?.preventDefault();
    if (!q.trim()) return;
    ctrl.current?.abort(); ctrl.current = new AbortController();
    setResults({ loading: true });
    api.search(q.trim(), { limit: 6, signal: ctrl.current.signal })
      .then((r) => setResults({ loading: false, movies: r.movies || [], corrected: r.corrected, didYouMean: r.didYouMean || [] }))
      .catch((error) => error.name !== 'AbortError' && setResults({ loading: false, error }));
  };
  const pick = (m) => {
    setPicked(m); setProv({ loading: true, data: null, error: null });
    api.providers(m.id).then((data) => setProv({ loading: false, data, error: null })).catch((error) => setProv({ loading: false, data: null, error }));
  };
  return (
    <section className="where-lookup glass">
      <div className="where-lookup__head">
        <p className="eyebrow">Busca una película</p>
        <h2 className="display">¿Dónde puedo verla en España?</h2>
      </div>
      <form className="where-search" onSubmit={search} role="search">
        <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Escribe un título (aunque sea con erratas): «Interstelar», «Oppenhaimer»…" aria-label="Título de la película" />
        <button className="btn btn-primary" type="submit">Buscar</button>
      </form>
      {results?.loading && <div className="where-hits">{[0, 1, 2].map((i) => <Skeleton key={i} h={72} radius={14} />)}</div>}
      {results?.error && <ErrorState error={results.error} compact />}
      {results && !results.loading && !results.error && (
        <>
          {results.corrected && <p className="small muted">Mostrando resultados para «{results.corrected}».</p>}
          {!results.movies.length ? <p className="muted">No se han encontrado películas para «{q}».</p> : (
            <div className="where-hits">
              {results.movies.map((m) => (
                <button key={m.id} className={`where-hit ${picked?.id === m.id ? 'is-active' : ''}`} onClick={() => pick(m)}>
                  {m.posterSmall ? <img src={m.posterSmall} alt="" loading="lazy" /> : <span className="where-hit__ph">🎬</span>}
                  <span><strong>{m.title}</strong><small>{[m.year, `★ ${fmtRating(m.rating)}`].filter(Boolean).join(' · ')}</small></span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {picked && (
        <div className="where-picked">
          <div className="where-picked__title"><h3>{picked.title} {picked.year ? <span className="muted">({picked.year})</span> : null}</h3><Link to={`/pelicula/${picked.id}`} className="btn btn-ghost btn-sm">Ver ficha</Link></div>
          {prov.loading && <Skeleton h={120} radius={16} />}
          {prov.error && <ErrorState error={prov.error} compact />}
          {prov.data && <WatchProviders providers={prov.data} title={picked.title} />}
        </div>
      )}
    </section>
  );
}

export default function WhereToWatch() {
  const [params, setParams] = useSearchParams();
  const [platforms, setPlatforms] = useState({ loading: true, list: [], error: null });
  const providerId = Number(params.get('provider')) || null;
  const monetization = params.get('type') || 'flatrate';
  const genre = Number(params.get('genre')) || null;
  useEffect(() => { api.platforms().then((list) => setPlatforms({ loading: false, list, error: null })).catch((error) => setPlatforms({ loading: false, list: [], error })); }, []);
  const set = (patch) => { const next = new URLSearchParams(params); Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k))); setParams(next, { replace: true }); };
  const provider = platforms.list.find((p) => p.id === providerId) || null;

  return (
    <div className="where">
      <header className="where-hero container">
        <p className="eyebrow">Streaming en España</p>
        <h1 className="display where-title">¿Dónde <span>ver</span>?</h1>
        <p className="muted where-sub">Elige una plataforma para descubrir qué películas tiene disponibles en España, o busca un título concreto. Datos de disponibilidad: JustWatch vía TMDB.</p>
      </header>

      <div className="container">
        <div className="where-platforms" role="listbox" aria-label="Plataformas">
          {platforms.loading && Array.from({ length: 8 }, (_, i) => <Skeleton key={i} h={104} radius={20} />)}
          {platforms.list.map((p, i) => (
            <button key={p.id} role="option" aria-selected={p.id === providerId} className={`where-platform ${p.id === providerId ? 'is-active' : ''}`} style={{ '--i': i }}
              onClick={() => set({ provider: p.id === providerId ? '' : String(p.id) })}>
              <span className="where-platform__logo">{p.logo ? <img src={p.logo} alt="" loading="lazy" /> : <b>{p.name.split(' ').map((w) => w[0]).join('').slice(0, 3)}</b>}</span>
              <span className="where-platform__name">{p.name}</span>
            </button>
          ))}
        </div>
        {platforms.error && <ErrorState error={platforms.error} compact />}

        {provider && (
          <section className="where-results">
            <div className="where-results__head">
              <h2 className="display">Disponible en España en <span className="grad-text">{provider.name}</span></h2>
              <div className="where-tabs" role="tablist">
                {MONETIZATION.map(([v, l]) => <button key={v} role="tab" aria-selected={monetization === v} className={`chip ${monetization === v ? 'is-active' : ''}`} onClick={() => set({ type: v === 'flatrate' ? '' : v })}>{l}</button>)}
              </div>
              <div className="where-genres">
                <button className={`chip ${!genre ? 'is-active' : ''}`} onClick={() => set({ genre: '' })}>Todos</button>
                {GENRES.map((g) => <button key={g.id} className={`chip ${genre === g.id ? 'is-active' : ''}`} onClick={() => set({ genre: genre === g.id ? '' : String(g.id) })}>{g.name}</button>)}
              </div>
              <p className="small muted">Datos de disponibilidad: JustWatch vía TMDB · región ES. {provider.searchUrl && <>Los enlaces «Buscar en {provider.name}» abren su buscador público.</>}</p>
            </div>
            <PlatformResults provider={provider} monetization={monetization} genre={genre} />
          </section>
        )}
        {!provider && !platforms.loading && <p className="where-hint muted">👆 Selecciona una plataforma para ver su catálogo en España.</p>}

        <MovieLookup />
      </div>
    </div>
  );
}
