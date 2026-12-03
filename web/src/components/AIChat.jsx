import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, streamChat } from '../lib/api.js';
import { fmtRating, fmtRuntime } from '../lib/format.js';
import '../styles/ai.css';

const CHAT_KEY = 'cv_ai_chat';
const MODEL_KEY = 'cv_ai_model';
const WATCHDOG_MS = 120000; // si el stream se corta sin evento «done», se cierra con aviso

export const AI_SUGGESTIONS = [
  '¿Dónde puedo ver Interstellar?',
  '¿Quién protagoniza Oppenheimer?',
  '¿Qué películas ha dirigido Christopher Nolan?',
  'Películas de terror de 2020',
  'Busca cines de Sevilla',
  'Ciencia ficción de los 90 de menos de 2 horas disponible en España',
  '¿Qué películas de terror puedo ver en Netflix?',
  'Recomiéndame una película',
];

const INTENT_LABELS = {
  search_movie: 'buscar película', where_to_watch: 'dónde ver', free_legal: 'gratis y legal', cast: 'reparto',
  director_filmography: 'filmografía de director', person_filmography: 'filmografía', discover: 'descubrir',
  cinemas_city: 'cines por ciudad', movie_in_cinema_city: 'película en cines', release_date: 'fecha de estreno',
  recommend: 'recomendación', navigate: 'navegación', smalltalk: 'conversación',
};

const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
const truncate = (s, n) => (s && s.length > n ? `${s.slice(0, n).replace(/\s+\S*$/, '')}…` : s);

function loadChat() {
  try {
    const arr = JSON.parse(sessionStorage.getItem(CHAT_KEY));
    if (!Array.isArray(arr)) return [];
    return arr.map((m) => (m.streaming ? { ...m, streaming: false, interrupted: true } : m));
  } catch { return []; }
}
function saveChat(msgs) {
  try { sessionStorage.setItem(CHAT_KEY, JSON.stringify(msgs.slice(-40))); } catch { /* cuota llena: se ignora */ }
}

/* ───────────── Markdown ligero: **negrita**, saltos de línea y listas ───────────── */
function inline(text, kb) {
  return String(text).split(/(\*\*[^*]+\*\*)/g).map((p, i) => (
    p.length > 4 && p.startsWith('**') && p.endsWith('**')
      ? <strong key={kb + i}>{p.slice(2, -2)}</strong>
      : <React.Fragment key={kb + i}>{p}</React.Fragment>
  ));
}
export function MarkdownLite({ text }) {
  const blocks = [];
  let para = [];
  let list = null;
  const flushPara = () => { if (para.length) { blocks.push({ type: 'p', lines: para }); para = []; } };
  const flushList = () => { if (list) { blocks.push(list); list = null; } };
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trimEnd();
    const ul = line.match(/^\s*[-*•]\s+(.*)$/);
    const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
    const h = line.match(/^#{1,4}\s+(.*)$/);
    if (ul || ol) {
      flushPara();
      const type = ul ? 'ul' : 'ol';
      if (!list || list.type !== type) { flushList(); list = { type, items: [] }; }
      list.items.push((ul || ol)[1]);
    } else if (!line.trim()) { flushPara(); flushList(); }
    else { flushList(); para.push(h ? `**${h[1]}**` : line); }
  }
  flushPara(); flushList();
  return blocks.map((b, i) => (b.type === 'p'
    ? <p key={i}>{b.lines.map((l, j) => <React.Fragment key={j}>{j > 0 && <br />}{inline(l, `${i}-${j}-`)}</React.Fragment>)}</p>
    : React.createElement(b.type, { key: i }, b.items.map((it, j) => <li key={j}>{inline(it, `${i}-${j}-`)}</li>))));
}

/* ───────────── Resultados visuales ───────────── */
function providerList(p) {
  if (!p) return [];
  if (Array.isArray(p)) return p;
  return [...(p.flatrate || []), ...(p.free || []), ...(p.ads || [])];
}

function MovieResult({ movie, go }) {
  const logos = providerList(movie.providers).filter((x) => x?.logo).slice(0, 5);
  const poster = movie.posterSmall || movie.poster;
  return (
    <article className="aic-movie">
      <div className="aic-movie__poster">
        {poster ? <img src={poster} alt={`Póster de ${movie.title}`} loading="lazy" decoding="async" /> : <span aria-hidden="true">🎬</span>}
      </div>
      <div className="aic-movie__body">
        <h4 className="aic-movie__title">{movie.title}</h4>
        <p className="aic-movie__meta">
          {movie.year || 'Sin fecha'}
          {movie.rating ? <> · <span className="aic-star" aria-label={`Nota ${fmtRating(movie.rating)} de 10`}>★ {fmtRating(movie.rating)}</span></> : null}
          {movie.runtime ? ` · ${fmtRuntime(movie.runtime)}` : ''}
        </p>
        {movie.overview && <p className="aic-movie__ov">{truncate(movie.overview, 150)}</p>}
        {logos.length > 0 && (
          <div className="aic-logos" aria-label="Disponible en">
            {logos.map((p) => <img key={p.id || p.name} src={p.logo} alt={p.name} title={p.name} loading="lazy" />)}
          </div>
        )}
        <button type="button" className="btn btn-sm btn-primary aic-movie__cta" onClick={() => go(`/pelicula/${movie.id}`)}>Abrir ficha</button>
      </div>
    </article>
  );
}

function CinemaResults({ cinemas, go }) {
  return (
    <ul className="aic-cinemas">
      {cinemas.slice(0, 8).map((c) => (
        <li key={c.id}>
          <span className="aic-cinemas__pin" aria-hidden="true">📍</span>
          <div className="aic-cinemas__info">
            <strong>{c.name}</strong>
            <span>{c.address || [c.city, c.province].filter(Boolean).join(', ') || 'Dirección no disponible'}</span>
            {c.distanceKm != null && <span className="aic-dist">a {Number(c.distanceKm).toFixed(1)} km</span>}
          </div>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => go(`/cines?cinema=${encodeURIComponent(c.id)}`)}>Ver en el mapa</button>
        </li>
      ))}
      {cinemas.length > 8 && <li className="aic-more">y {cinemas.length - 8} cines más en el mapa</li>}
    </ul>
  );
}

function PeopleResults({ people, go }) {
  return (
    <div className="aic-people">
      {people.slice(0, 10).map((p) => (
        <button type="button" key={p.id} className="aic-person" onClick={() => go(`/persona/${p.id}`)}>
          <span className="aic-person__ph">{p.photo ? <img src={p.photo} alt="" loading="lazy" decoding="async" /> : <span aria-hidden="true">👤</span>}</span>
          <span className="aic-person__name">{p.name}</span>
          {(p.character || p.job || p.department) && <span className="aic-person__role">{p.character || p.job || p.department}</span>}
        </button>
      ))}
    </div>
  );
}

const PROVIDER_GROUPS = [['flatrate', 'Suscripción'], ['free', 'Gratis'], ['ads', 'Gratis con anuncios'], ['rent', 'Alquiler'], ['buy', 'Compra']];
function ProvidersResult({ providers }) {
  if (Array.isArray(providers)) {
    if (!providers.length) return null;
    return <div className="aic-logos aic-logos--lg">{providers.map((p) => (p.logo ? <img key={p.id || p.name} src={p.logo} alt={p.name} title={p.name} /> : <span key={p.id || p.name} className="badge">{p.name}</span>))}</div>;
  }
  const groups = PROVIDER_GROUPS.map(([k, label]) => [label, providers[k] || []]).filter(([, l]) => l.length);
  return (
    <div className="aic-providers">
      {!groups.length && <p className="aic-note">No consta disponibilidad en plataformas en España según JustWatch (vía TMDB).</p>}
      {groups.map(([label, list]) => (
        <div key={label} className="aic-providers__row">
          <span className="aic-providers__label">{label}</span>
          <div className="aic-logos aic-logos--lg">
            {list.map((p) => {
              const img = p.logo ? <img src={p.logo} alt={p.name} title={p.name} loading="lazy" /> : <span className="badge">{p.name}</span>;
              return p.searchUrl ? <a key={p.id || p.name} href={p.searchUrl} target="_blank" rel="noopener noreferrer" aria-label={`Buscar en ${p.name}`}>{img}</a> : <span key={p.id || p.name}>{img}</span>;
            })}
          </div>
        </div>
      ))}
      <p className="aic-attrib">
        {providers.attribution || 'Datos de disponibilidad: JustWatch vía TMDB'}
        {providers.link && <> · <a href={providers.link} target="_blank" rel="noopener noreferrer">Ver en TMDB</a></>}
      </p>
    </div>
  );
}

function fmtTime(iso, region) {
  try {
    return new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: region === 'Canarias' ? 'Atlantic/Canary' : 'Europe/Madrid' });
  } catch { return iso; }
}
function ShowtimesResults({ showtimes, go }) {
  const list = Array.isArray(showtimes) ? showtimes : [showtimes];
  return (
    <div className="aic-showtimes">
      {list.filter(Boolean).map((item, i) => {
        const st = item.showtimes || item;
        const cinema = item.cinema;
        return (
          <div key={i} className="aic-st">
            {cinema && (
              <div className="aic-st__head">
                <strong>{cinema.name}</strong>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => go(`/cines?cinema=${encodeURIComponent(cinema.id)}`)}>Ver cine</button>
              </div>
            )}
            {st.verified ? (
              (st.films || []).length ? (st.films || []).map((f, j) => (
                <div key={j} className="aic-st__film">
                  <span className="aic-st__title">{f.title}</span>
                  <div className="aic-st__chips">
                    {(f.sessions || []).map((s, k) => {
                      const label = [fmtTime(s.start, cinema?.region), s.language, s.format].filter(Boolean).join(' · ');
                      return s.bookingUrl
                        ? <a key={k} className="aic-time" href={s.bookingUrl} target="_blank" rel="noopener noreferrer">{label}</a>
                        : <span key={k} className="aic-time">{label}</span>;
                    })}
                  </div>
                </div>
              )) : <p className="aic-note">No hay sesiones publicadas para esta fecha.</p>
            ) : (
              <div className="aic-st__unverified">
                <strong>Horarios no verificados</strong>
                <p>{st.reason || 'No disponemos de una fuente verificada de sesiones para este cine.'}</p>
                {st.officialUrl && <a className="btn btn-sm btn-ghost" href={st.officialUrl} target="_blank" rel="noopener noreferrer">Consultar en la web oficial</a>}
              </div>
            )}
            {st.verified && st.provider && <p className="aic-attrib">Fuente: {st.provider}</p>}
          </div>
        );
      })}
    </div>
  );
}

function Results({ results, go }) {
  if (!results) return null;
  const { movies, cinemas, people, showtimes, providers } = results;
  return (
    <div className="aic-results">
      {providers && (Array.isArray(providers) ? providers.length > 0 : true) && <ProvidersResult providers={providers} />}
      {movies?.length > 0 && <div className="aic-movies">{movies.slice(0, 8).map((m) => <MovieResult key={m.id} movie={m} go={go} />)}</div>}
      {people?.length > 0 && <PeopleResults people={people} go={go} />}
      {cinemas?.length > 0 && <CinemaResults cinemas={cinemas} go={go} />}
      {showtimes && <ShowtimesResults showtimes={showtimes} go={go} />}
    </div>
  );
}

/* ───────────── Estado de la IA local ───────────── */
function CopyBtn({ text }) {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" className="aic-copy" onClick={() => { navigator.clipboard?.writeText(text).then(() => { setOk(true); setTimeout(() => setOk(false), 1600); }).catch(() => {}); }}>
      {ok ? 'Copiado ✓' : 'Copiar'}
    </button>
  );
}

function StatusBar({ status, statusError, model, setModel, compact, onRetry }) {
  const [open, setOpen] = useState(false);
  const models = status?.models || [];
  const available = Boolean(status?.available);
  const install = status?.install || {};
  const cmds = [['Linux', install.linux], ['macOS', install.mac], ['Windows', install.windows], ['Descargar modelo', install.pull]].filter(([, c]) => c);
  let pill;
  if (!status && !statusError) pill = <span className="aic-conn is-loading"><span className="aic-conn__dot" />Comprobando IA local…</span>;
  else if (statusError) pill = <span className="aic-conn is-off"><span className="aic-conn__dot" />Sin conexión con el backend</span>;
  else if (available) pill = <span className="aic-conn is-on"><span className="aic-conn__dot" />IA local conectada{model ? ` · ${model}` : ''}</span>;
  else pill = <span className="aic-conn is-off"><span className="aic-conn__dot" />Ollama no detectado</span>;

  return (
    <div className={`aic-status ${compact ? 'is-compact' : ''}`}>
      <div className="aic-status__row">
        <span role="status" aria-live="polite">{pill}</span>
        <div className="aic-status__tools">
          {available && models.length > 0 && (
            <label className="aic-model">
              <span className="sr-only">Modelo de IA local</span>
              <select className="select" value={model || ''} onChange={(e) => setModel(e.target.value)}>
                {models.map((m) => <option key={m.name} value={m.name}>{m.name}{m.parameterSize ? ` (${m.parameterSize})` : ''}</option>)}
              </select>
            </label>
          )}
          {(statusError || (status && !available)) && (
            <button type="button" className="aic-linkbtn" onClick={onRetry}>Reintentar</button>
          )}
          {status && !available && cmds.length > 0 && (
            <button type="button" className="aic-linkbtn" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? 'Ocultar instalación' : 'Cómo instalar'}</button>
          )}
        </div>
      </div>
      {(statusError || (status && !available)) && (
        <p className="aic-status__note">
          {statusError
            ? 'No se puede contactar con el backend de CineVerso. Revisa que esté en marcha o configura su dirección en '
            : 'Sin Ollama, las respuestas salen del motor de búsqueda de CineVerso, sin IA generativa. '}
          {statusError ? <Link to="/estado">Estado</Link> : null}
          {statusError ? '.' : null}
        </p>
      )}
      {open && status && !available && (
        <div className="aic-install">
          <p>Instala Ollama en el mismo equipo que el backend de CineVerso y descarga un modelo{status.recommendedModel ? <> (recomendado: <strong>{status.recommendedModel}</strong>)</> : null}:</p>
          {cmds.map(([label, cmd]) => (
            <div key={label} className="aic-install__cmd">
              <span className="aic-install__os">{label}</span>
              <code>{cmd}</code>
              <CopyBtn text={cmd} />
            </div>
          ))}
          <p className="aic-status__note">Después pulsa «Reintentar». Tus preguntas se procesan en tu máquina; no se envían a proveedores de IA externos.</p>
        </div>
      )}
    </div>
  );
}

/* ───────────── Chat ───────────── */
export default function AIChat({ compact = false, movieId: movieIdProp, ask, autoFocus = false, onNavigate, className = '' }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [messages, setMessages] = useState(loadChat);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);
  const [statusError, setStatusError] = useState(null);
  const [model, setModelState] = useState(() => { try { return localStorage.getItem(MODEL_KEY) || ''; } catch { return ''; } });
  const [toast, setToast] = useState(null);
  const abortRef = useRef(null);
  const watchdogRef = useRef(null);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const stickRef = useRef(true);
  const messagesRef = useRef(messages);
  const pendingNavRef = useRef(null);
  messagesRef.current = messages;

  const routeMovieId = location.pathname.match(/^\/pelicula\/(\d+)/)?.[1];
  const movieId = movieIdProp ?? (routeMovieId ? Number(routeMovieId) : undefined);

  const loadStatus = useCallback(() => {
    setStatusError(null);
    api.aiStatus().then((s) => {
      setStatus(s);
      const names = (s.models || []).map((m) => m.name);
      setModelState((cur) => (cur && names.includes(cur) ? cur : (s.selectedModel && names.includes(s.selectedModel) ? s.selectedModel : names.includes(s.recommendedModel) ? s.recommendedModel : names[0] || '')));
    }).catch((e) => { setStatus(null); setStatusError(e); });
  }, []);
  useEffect(() => { loadStatus(); }, [loadStatus]);

  const setModel = (m) => { setModelState(m); try { localStorage.setItem(MODEL_KEY, m); } catch { /* */ } };

  useEffect(() => { saveChat(messages); }, [messages]);
  useEffect(() => () => { abortRef.current?.(); clearTimeout(watchdogRef.current); }, []);
  useEffect(() => { if (autoFocus) setTimeout(() => inputRef.current?.focus(), 60); }, [autoFocus]);

  // Autoscroll mientras el usuario esté cerca del final
  useEffect(() => {
    const el = listRef.current;
    if (el && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [messages]);
  const onScroll = () => {
    const el = listRef.current;
    if (el) stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const showToast = (text) => { setToast(text); setTimeout(() => setToast(null), 2600); };

  const doNavigate = useCallback((action) => {
    const to = action.to;
    if (!to || to === location.pathname + location.search) return;
    showToast(`Abriendo ${action.label || to}…`);
    navigate(to);
    onNavigate?.(to);
  }, [navigate, location.pathname, location.search, onNavigate]);

  const go = useCallback((to) => { navigate(to); onNavigate?.(to); }, [navigate, onNavigate]);

  const finish = useCallback(() => {
    clearTimeout(watchdogRef.current);
    abortRef.current = null;
    setBusy(false);
    if (pendingNavRef.current) { const a = pendingNavRef.current; pendingNavRef.current = null; doNavigate(a); }
  }, [doNavigate]);

  const send = useCallback((textArg) => {
    const text = String(textArg ?? '').trim();
    if (!text || abortRef.current) return;
    const userMsg = { id: uid(), role: 'user', content: text };
    const asstId = uid();
    const history = [...messagesRef.current, userMsg];
    setMessages([...history, { id: asstId, role: 'assistant', content: '', streaming: true, actions: [] }]);
    setInput('');
    setBusy(true);
    stickRef.current = true;
    const payload = history.filter((m) => m.content && !m.error).slice(-12).map((m) => ({ role: m.role, content: m.content }));
    const update = (fn) => setMessages((ms) => ms.map((m) => (m.id === asstId ? { ...m, ...fn(m) } : m)));
    const kick = () => {
      clearTimeout(watchdogRef.current);
      watchdogRef.current = setTimeout(() => {
        abortRef.current?.();
        update(() => ({ streaming: false, error: 'La respuesta se interrumpió (sin datos durante 2 minutos).' }));
        finish();
      }, WATCHDOG_MS);
    };
    kick();
    abortRef.current = streamChat({ messages: payload, model: model || undefined, context: { route: location.pathname, movieId } }, {
      onIntent: (intent) => { kick(); update(() => ({ intent })); },
      onResults: (results) => { kick(); update((m) => ({ results: { ...(m.results || {}), ...results } })); },
      onAction: (action) => {
        kick();
        update((m) => ({ actions: [...(m.actions || []), action] }));
        if (action?.type === 'navigate' && action.to) {
          // En el widget flotante se navega al instante (el chat sigue abierto); en la página /ai, al terminar.
          if (compact) doNavigate(action); else pendingNavRef.current = action;
        }
      },
      onToken: (t) => { kick(); update((m) => ({ content: m.content + (t?.text || '') })); },
      onDone: (d) => { update(() => ({ done: d || {}, streaming: false })); finish(); },
      onError: (e) => { update(() => ({ error: e?.message || 'Error de conexión con CineVerso AI', streaming: false })); finish(); },
    });
  }, [model, location.pathname, movieId, compact, doNavigate, finish]);

  const stop = () => {
    abortRef.current?.();
    pendingNavRef.current = null;
    setMessages((ms) => ms.map((m) => (m.streaming ? { ...m, streaming: false, stopped: true } : m)));
    finish();
  };
  const clear = () => {
    if (abortRef.current) stop();
    setMessages([]);
    try { sessionStorage.removeItem(CHAT_KEY); } catch { /* */ }
    inputRef.current?.focus();
  };

  // Pregunta externa (widget / buscador global / ?q=)
  const lastAsk = useRef(null);
  useEffect(() => {
    if (!ask?.q || ask.nonce === lastAsk.current) return;
    lastAsk.current = ask.nonce;
    if (abortRef.current) { setInput(ask.q); return; }
    send(ask.q);
  }, [ask, send]);

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(input); }
  };
  const onSubmit = (e) => { e.preventDefault(); send(input); };

  return (
    <div className={`aic ${compact ? 'aic--compact' : 'aic--full'} ${className}`}>
      <StatusBar status={status} statusError={statusError} model={model} setModel={setModel} compact={compact} onRetry={loadStatus} />

      <div className="aic-log" ref={listRef} onScroll={onScroll} role="log" aria-live="polite" aria-relevant="additions text" aria-busy={busy} aria-label="Conversación con CineVerso AI">
        {messages.length === 0 && (
          <div className="aic-empty">
            <div className="aic-empty__orb" aria-hidden="true" />
            <p className="aic-empty__title">¿Qué te apetece ver hoy?</p>
            <p className="aic-empty__text">Pregunta por películas, reparto, directores, plataformas en España o cines cercanos. Las respuestas se basan en datos reales de CineVerso.</p>
          </div>
        )}
        {messages.map((m) => (m.role === 'user' ? (
          <div key={m.id} className="aic-msg aic-msg--user"><div className="aic-bubble">{m.content}</div></div>
        ) : (
          <div key={m.id} className="aic-msg aic-msg--ai">
            <div className="aic-avatar" aria-hidden="true" />
            <div className="aic-bubble">
              {m.intent?.type && (
                <span className="aic-intent" title="Intención detectada (depuración)">
                  Intención: {INTENT_LABELS[m.intent.type] || m.intent.type}
                  {typeof m.intent.confidence === 'number' ? ` · ${Math.round(m.intent.confidence * 100)}%` : ''}
                </span>
              )}
              {m.content ? (
                <div className={`aic-md ${m.streaming ? 'is-streaming' : ''}`}><MarkdownLite text={m.content} /></div>
              ) : m.streaming ? (
                <div className="aic-typing" aria-label="CineVerso AI está escribiendo"><span /><span /><span /></div>
              ) : null}
              <Results results={m.results} go={go} />
              {m.actions?.length > 0 && (
                <div className="aic-actions">
                  {m.actions.filter((a) => a?.to).map((a, i) => (
                    <button type="button" key={i} className="btn btn-sm btn-glass" onClick={() => go(a.to)}>➜ {a.label || a.to}</button>
                  ))}
                </div>
              )}
              {m.error && <div className="aic-error" role="alert">⚠️ {m.error}</div>}
              {m.stopped && <p className="aic-note">Respuesta detenida.</p>}
              {m.interrupted && !m.done && !m.error && <p className="aic-note">Respuesta interrumpida.</p>}
              {m.done && (m.done.llm
                ? <span className="aic-badge is-llm">✦ Generado localmente con {m.done.model || 'Ollama'}</span>
                : <span className="aic-badge is-rules">Respuesta sin IA generativa (Ollama no disponible)</span>)}
            </div>
          </div>
        )))}
      </div>

      {toast && <div className="aic-toast" role="status">{toast}</div>}

      {messages.length === 0 && (
        <div className="aic-suggest" aria-label="Sugerencias">
          {(compact ? AI_SUGGESTIONS.slice(0, 5) : AI_SUGGESTIONS).map((s) => (
            <button type="button" key={s} className="chip aic-chip" onClick={() => send(s)} disabled={busy}>{s}</button>
          ))}
        </div>
      )}

      <form className="aic-form" onSubmit={onSubmit}>
        <label htmlFor={compact ? 'aic-input-w' : 'aic-input'} className="sr-only">Escribe tu pregunta</label>
        <textarea
          id={compact ? 'aic-input-w' : 'aic-input'}
          ref={inputRef}
          className="aic-input"
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Pregunta a CineVerso AI…"
          maxLength={1000}
        />
        <div className="aic-form__btns">
          {messages.length > 0 && !busy && (
            <button type="button" className="aic-iconbtn" onClick={clear} title="Borrar conversación" aria-label="Borrar conversación">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M9 3h6l1 2h4v2H4V5h4l1-2Zm-3 6h12l-1 12H7L6 9Zm4 2v8h2v-8h-2Zm4 0v8h2v-8h-2Z" /></svg>
            </button>
          )}
          {busy ? (
            <button type="button" className="aic-send is-stop" onClick={stop} aria-label="Detener respuesta" title="Detener">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" /></svg>
            </button>
          ) : (
            <button type="submit" className="aic-send" disabled={!input.trim()} aria-label="Enviar pregunta" title="Enviar (Enter)">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M3.4 20.4 21 12 3.4 3.6 3.3 10l12.6 2-12.6 2z" /></svg>
            </button>
          )}
        </div>
      </form>
      {!compact && <p className="aic-hint">Enter para enviar · Mayús + Enter para salto de línea</p>}
    </div>
  );
}
