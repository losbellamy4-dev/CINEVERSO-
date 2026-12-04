import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { CATEGORIES, TMDB_GENRES, ES_PLATFORMS } from '@shared/categories.js';
import MovieGrid from '../components/MovieGrid.jsx';
import { ErrorState, EmptyState } from '../components/Feedback.jsx';
import '../styles/pages/movies.css';

const DECADES = [1970, 1980, 1990, 2000, 2010, 2020];
const LANGS = [['es', 'Español'], ['en', 'Inglés'], ['fr', 'Francés'], ['it', 'Italiano'], ['ja', 'Japonés'], ['ko', 'Coreano'], ['de', 'Alemán'], ['pt', 'Portugués'], ['hi', 'Hindi'], ['zh', 'Chino']];
const SORTS = [['popularity', 'Más populares'], ['rating', 'Mejor valoradas'], ['date', 'Más recientes'], ['votes', 'Más votadas'], ['title', 'Título (A-Z)']];
const MONETIZATION = [['flatrate', 'Suscripción'], ['rent', 'Alquiler'], ['buy', 'Compra'], ['free', 'Gratis']];
const RUNTIMES = [['', 'Cualquiera'], ['90', 'Hasta 90 min'], ['120', 'Hasta 2 horas'], ['150', 'Hasta 2 h 30 min']];
const GENRES = Object.entries(TMDB_GENRES).filter(([id]) => id !== '10770').map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'es'));
const FILTER_KEYS = ['genres', 'decade', 'yearFrom', 'yearTo', 'runtimeMax', 'minRating', 'providers', 'monetization', 'language', 'category'];
const API_KEYS = [...FILTER_KEYS, 'sort'];
const MAX_PAGES = 500;
const THIS_YEAR = new Date().getFullYear();
const fmtInt = (n) => Number(n || 0).toLocaleString('es-ES');

export default function Movies() {
  const [sp, setSp] = useSearchParams();
  const [sheet, setSheet] = useState(false);
  const [platforms, setPlatforms] = useState(null);
  const [retry, setRetry] = useState(0);
  const get = (k) => sp.get(k) || '';
  const list = (k) => get(k).split(',').filter(Boolean);
  const q = get('q').trim();

  const update = useCallback((patch) => {
    setSp((prev) => {
      const p = new URLSearchParams(prev);
      Object.entries(patch).forEach(([k, v]) => {
        const val = Array.isArray(v) ? v.join(',') : v;
        if (val === '' || val == null) p.delete(k); else p.set(k, String(val));
      });
      return p;
    }, { replace: true });
  }, [setSp]);
  const toggleIn = (k, v) => { const cur = list(k); update({ [k]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] }); };
  const clearAll = () => update(Object.fromEntries([...FILTER_KEYS, 'q'].map((k) => [k, ''])));
  const activeCount = FILTER_KEYS.filter((k) => get(k)).length;

  useEffect(() => { document.title = 'Películas · CineVerso'; }, []);
  useEffect(() => {
    api.platforms().then((p) => setPlatforms(Array.isArray(p) && p.length ? p : null)).catch(() => setPlatforms(null));
  }, []);
  const platformList = platforms || ES_PLATFORMS.map((p) => ({ id: p.id, name: p.name, logo: null }));

  // ── Datos: búsqueda por texto o catálogo filtrado con scroll infinito ──
  const paramsKey = useMemo(() => { const p = new URLSearchParams(sp); p.sort(); return p.toString(); }, [sp]);
  const apiParams = useMemo(() => {
    const o = {};
    API_KEYS.forEach((k) => { const v = sp.get(k); if (v) o[k] = v; });
    return o;
  }, [paramsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const [res, setRes] = useState({ items: [], page: 0, totalPages: 0, totalResults: 0, loading: true, more: false, error: null, search: null });
  const resRef = useRef(res); resRef.current = res;
  const gen = useRef(0);
  const busy = useRef(false);

  useEffect(() => {
    const g = ++gen.current;
    busy.current = true;
    setRes({ items: [], page: 0, totalPages: 0, totalResults: 0, loading: true, more: false, error: null, search: null });
    const req = q ? api.search(q, { limit: 40 }) : api.discover({ ...apiParams, page: 1 });
    req.then((d) => {
      if (g !== gen.current) return;
      if (q) setRes({ items: d.movies || [], page: 1, totalPages: 1, totalResults: (d.movies || []).length, loading: false, more: false, error: null, search: d });
      else setRes({ items: d.results || [], page: d.page || 1, totalPages: Math.min(d.totalPages || 1, MAX_PAGES), totalResults: d.totalResults || 0, loading: false, more: false, error: null, search: null });
    }).catch((error) => { if (g === gen.current) setRes((s) => ({ ...s, loading: false, error })); })
      .finally(() => { if (g === gen.current) busy.current = false; });
  }, [paramsKey, retry]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadMore = useCallback(() => {
    const s = resRef.current;
    if (q || busy.current || s.error || s.loading || !s.page || s.page >= s.totalPages) return;
    const g = gen.current;
    busy.current = true;
    setRes((x) => ({ ...x, more: true }));
    api.discover({ ...apiParams, page: s.page + 1 }).then((d) => {
      if (g !== gen.current) return;
      setRes((x) => {
        const seen = new Set(x.items.map((m) => m.id));
        return { ...x, items: [...x.items, ...(d.results || []).filter((m) => !seen.has(m.id))], page: d.page || x.page + 1, totalPages: Math.min(d.totalPages || x.totalPages, MAX_PAGES), more: false };
      });
    }).catch(() => { if (g === gen.current) setRes((x) => ({ ...x, more: false, totalPages: x.page })); })
      .finally(() => { if (g === gen.current) busy.current = false; });
  }, [q, apiParams]);

  const sentinel = useRef(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !('IntersectionObserver' in window)) return undefined;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) loadMore(); }, { rootMargin: '900px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [loadMore, res.items.length, res.loading]);

  // Filtros aplicables en cliente a los resultados de búsqueda por texto
  const items = useMemo(() => {
    if (!q) return res.items;
    const g = list('genres').map(Number), lang = get('language'), min = Number(get('minRating')) || 0;
    const dec = Number(get('decade')) || 0;
    const yf = Number(get('yearFrom')) || (dec || 0), yt = Number(get('yearTo')) || (dec ? dec + 9 : 0);
    return res.items.filter((m) => (!g.length || (m.genreIds || []).some((id) => g.includes(id)))
      && (!lang || m.originalLanguage === lang) && (!min || m.rating >= min)
      && (!yf || (m.year && m.year >= yf)) && (!yt || (m.year && m.year <= yt)));
  }, [res.items, paramsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cerrar hoja de filtros con Escape y bloquear scroll en móvil
  useEffect(() => {
    if (!sheet) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setSheet(false); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [sheet]);

  const total = q ? items.length : res.totalResults;
  const chips = [
    ...list('genres').map((id) => ({ k: 'genres', v: id, label: TMDB_GENRES[id] || id })),
    get('decade') && { k: 'decade', label: `Años ${String(get('decade')).slice(2)}` },
    get('yearFrom') && { k: 'yearFrom', label: `Desde ${get('yearFrom')}` },
    get('yearTo') && { k: 'yearTo', label: `Hasta ${get('yearTo')}` },
    get('runtimeMax') && { k: 'runtimeMax', label: `≤ ${get('runtimeMax')} min` },
    get('minRating') && { k: 'minRating', label: `★ ${get('minRating')}+` },
    ...list('providers').map((id) => ({ k: 'providers', v: id, label: platformList.find((p) => String(p.id) === id)?.name || `Plataforma ${id}` })),
    ...list('monetization').map((v) => ({ k: 'monetization', v, label: MONETIZATION.find(([x]) => x === v)?.[1] || v })),
    get('language') && { k: 'language', label: LANGS.find(([c]) => c === get('language'))?.[1] || get('language') },
    get('category') && { k: 'category', label: CATEGORIES.find((c) => c.slug === get('category'))?.name || get('category') },
  ].filter(Boolean);
  const removeChip = (c) => (c.v ? toggleIn(c.k, c.v) : update({ [c.k]: '' }));

  return (
    <div className="movies container">
      <header className="movies-head">
        <div>
          <p className="eyebrow">Catálogo desde 1970 · datos de TMDB</p>
          <h1 className="display movies-title">Películas</h1>
        </div>
        <SearchBox value={q} onSubmit={(v) => update({ q: v })} />
      </header>

      <div className="movies-toolbar">
        <button type="button" className="btn btn-glass movies-filter-btn" onClick={() => setSheet(true)} aria-expanded={sheet} aria-controls="movies-filters">
          ⚙ Filtros {activeCount > 0 && <span className="movies-count-badge">{activeCount}</span>}
        </button>
        <p className="movies-total" aria-live="polite">
          {res.loading ? 'Buscando…' : res.error ? '' : `${fmtInt(total)} película${total === 1 ? '' : 's'}${q ? ` para «${q}»` : ''}`}
        </p>
        <label className="movies-sort">
          <span className="sr-only">Ordenar por</span>
          <select className="select" value={get('sort') || 'popularity'} onChange={(e) => update({ sort: e.target.value === 'popularity' ? '' : e.target.value })} disabled={Boolean(q)}>
            {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>

      {(chips.length > 0 || q) && (
        <div className="movies-chips">
          {q && <button type="button" className="chip is-active" onClick={() => update({ q: '' })}>«{q}» ✕</button>}
          {chips.map((c) => <button key={`${c.k}-${c.v || ''}`} type="button" className="chip" onClick={() => removeChip(c)} aria-label={`Quitar filtro ${c.label}`}>{c.label} ✕</button>)}
          <button type="button" className="movies-clear" onClick={clearAll}>Limpiar filtros</button>
        </div>
      )}

      {q && res.search && (res.search.corrected || res.search.didYouMean?.length > 0) && (
        <div className="movies-suggest">
          {res.search.corrected && <p>Mostrando resultados para <strong>«{res.search.corrected}»</strong>.</p>}
          {res.search.didYouMean?.length > 0 && (
            <p>¿Quizás quisiste decir…? {res.search.didYouMean.map((s) => <button key={s} type="button" className="chip" onClick={() => update({ q: s })}>{s}</button>)}</p>
          )}
        </div>
      )}
      {q && (get('runtimeMax') || get('providers') || get('monetization') || get('category')) && (
        <p className="movies-note muted">Con búsqueda por texto se aplican género, década/años, nota e idioma. Quita el texto para filtrar también por duración, plataformas o categoría.</p>
      )}

      <div className="movies-layout">
        <div className={`movies-backdrop ${sheet ? 'is-open' : ''}`} onClick={() => setSheet(false)} aria-hidden="true" />
        <aside id="movies-filters" className={`movies-filters ${sheet ? 'is-open' : ''}`} aria-label="Filtros">
          <div className="movies-filters__head">
            <p className="movies-filters__title">Filtros {activeCount > 0 && <span className="movies-count-badge">{activeCount}</span>}</p>
            <button type="button" className="movies-clear" onClick={clearAll} disabled={!activeCount && !q}>Limpiar filtros</button>
            <button type="button" className="btn-icon movies-filters__close" onClick={() => setSheet(false)} aria-label="Cerrar filtros">✕</button>
          </div>
          <div className="movies-filters__body">
            <Group title="Géneros">
              <div className="movies-chipset">
                {GENRES.map((g) => <button key={g.id} type="button" className={`chip ${list('genres').includes(g.id) ? 'is-active' : ''}`} aria-pressed={list('genres').includes(g.id)} onClick={() => toggleIn('genres', g.id)}>{g.name}</button>)}
              </div>
            </Group>
            <Group title="Década">
              <div className="movies-chipset">
                {DECADES.map((d) => {
                  const on = get('decade') === String(d);
                  return <button key={d} type="button" className={`chip ${on ? 'is-active' : ''}`} aria-pressed={on} onClick={() => update({ decade: on ? '' : d, yearFrom: '', yearTo: '' })}>{d}s</button>;
                })}
              </div>
              <YearRange from={get('yearFrom')} to={get('yearTo')} onCommit={(yearFrom, yearTo) => update({ yearFrom, yearTo, decade: yearFrom || yearTo ? '' : get('decade') })} />
            </Group>
            <Group title="Duración máxima">
              <select className="select" value={get('runtimeMax')} onChange={(e) => update({ runtimeMax: e.target.value })}>
                {RUNTIMES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Group>
            <Group title="Nota mínima">
              <RatingSlider value={Number(get('minRating')) || 0} onCommit={(v) => update({ minRating: v ? v : '' })} />
            </Group>
            <Group title="Plataformas en España">
              <div className="movies-chipset">
                {platformList.map((p) => {
                  const on = list('providers').includes(String(p.id));
                  return (
                    <button key={p.id} type="button" className={`chip movies-prov ${on ? 'is-active' : ''}`} aria-pressed={on} onClick={() => toggleIn('providers', String(p.id))}>
                      {p.logo && <img src={p.logo} alt="" loading="lazy" decoding="async" />}{p.name}
                    </button>
                  );
                })}
              </div>
            </Group>
            <Group title="Tipo de acceso">
              <div className="movies-chipset">
                {MONETIZATION.map(([v, l]) => <button key={v} type="button" className={`chip ${list('monetization').includes(v) ? 'is-active' : ''}`} aria-pressed={list('monetization').includes(v)} onClick={() => toggleIn('monetization', v)}>{l}</button>)}
              </div>
            </Group>
            <Group title="Idioma original">
              <select className="select" value={get('language')} onChange={(e) => update({ language: e.target.value })}>
                <option value="">Cualquiera</option>
                {LANGS.map(([c, l]) => <option key={c} value={c}>{l}</option>)}
              </select>
            </Group>
            <Group title="Categoría">
              <select className="select" value={get('category')} onChange={(e) => update({ category: e.target.value })}>
                <option value="">Todas</option>
                {CATEGORIES.map((c) => <option key={c.slug} value={c.slug}>{c.icon} {c.name}</option>)}
              </select>
            </Group>
          </div>
          <div className="movies-filters__foot">
            <button type="button" className="btn btn-primary" onClick={() => setSheet(false)}>
              {res.loading ? 'Ver resultados' : `Ver ${fmtInt(total)} resultados`}
            </button>
          </div>
        </aside>

        <section className="movies-results" aria-busy={res.loading}>
          {res.error ? (
            <ErrorState error={res.error} onRetry={() => setRetry((n) => n + 1)} />
          ) : !res.loading && items.length === 0 ? (
            <EmptyState icon="🎞️" title="Sin resultados" text="No hay películas que cumplan todos los filtros. Prueba a quitar alguno." action={<button type="button" className="btn btn-primary" onClick={clearAll}>Limpiar filtros</button>} />
          ) : (
            <MovieGrid key={paramsKey} movies={items} loading={res.loading || res.more} skeleton={res.loading ? 12 : 6} />
          )}
          <div ref={sentinel} className="movies-sentinel" aria-hidden="true" />
          {!q && !res.loading && !res.error && items.length > 0 && res.page >= res.totalPages && (
            <p className="movies-end muted">{res.totalPages >= MAX_PAGES ? 'Has llegado al límite de 500 páginas. Afina los filtros para ver más.' : 'Has llegado al final del catálogo con estos filtros.'}</p>
          )}
        </section>
      </div>
    </div>
  );
}

function Group({ title, children }) {
  return (
    <fieldset className="movies-group">
      <legend>{title}</legend>
      {children}
    </fieldset>
  );
}

function SearchBox({ value, onSubmit }) {
  const [v, setV] = useState(value);
  useEffect(() => { setV(value); }, [value]);
  useEffect(() => {
    if (v.trim() === value) return undefined;
    const t = setTimeout(() => onSubmit(v.trim()), 550);
    return () => clearTimeout(t);
  }, [v]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <form className="movies-search" role="search" onSubmit={(e) => { e.preventDefault(); onSubmit(v.trim()); }}>
      <span aria-hidden="true">🔍</span>
      <label htmlFor="movies-q" className="sr-only">Buscar películas</label>
      <input id="movies-q" className="input" type="search" placeholder="Título, saga, director…" value={v} onChange={(e) => setV(e.target.value)} autoComplete="off" />
    </form>
  );
}

function YearRange({ from, to, onCommit }) {
  const [f, setF] = useState(from);
  const [t, setT] = useState(to);
  const [err, setErr] = useState('');
  useEffect(() => { setF(from); setT(to); }, [from, to]);
  const commit = () => {
    const a = f ? Math.max(1970, Math.min(THIS_YEAR + 3, Number(f))) : '';
    const b = t ? Math.max(1970, Math.min(THIS_YEAR + 3, Number(t))) : '';
    if (a && b && a > b) { setErr('El año inicial no puede ser posterior al final.'); return; }
    setErr('');
    if (String(a) !== String(from) || String(b) !== String(to)) onCommit(a, b);
  };
  const onKey = (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } };
  return (
    <div className="movies-years">
      <label><span>Desde</span><input className="input" type="number" min="1970" max={THIS_YEAR + 3} placeholder="1970" value={f} onChange={(e) => setF(e.target.value)} onBlur={commit} onKeyDown={onKey} /></label>
      <label><span>Hasta</span><input className="input" type="number" min="1970" max={THIS_YEAR + 3} placeholder={String(THIS_YEAR)} value={t} onChange={(e) => setT(e.target.value)} onBlur={commit} onKeyDown={onKey} /></label>
      {err && <p className="movies-err" role="alert">{err}</p>}
    </div>
  );
}

function RatingSlider({ value, onCommit }) {
  const [v, setV] = useState(value);
  useEffect(() => { setV(value); }, [value]);
  useEffect(() => {
    if (v === value) return undefined;
    const t = setTimeout(() => onCommit(v), 350);
    return () => clearTimeout(t);
  }, [v]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="movies-rating">
      <input type="range" min="0" max="9" step="0.5" value={v} onChange={(e) => setV(Number(e.target.value))} aria-label="Nota mínima" style={{ '--p': `${(v / 9) * 100}%` }} />
      <output className="movies-rating__value">{v ? `★ ${v}+` : 'Cualquiera'}</output>
    </div>
  );
}
