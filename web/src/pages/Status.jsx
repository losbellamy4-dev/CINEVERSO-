import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, getApiBase, setApiBase } from '../lib/api.js';
import { timeAgo } from '../lib/format.js';
import UpdatedAt from '../components/UpdatedAt.jsx';
import { ErrorState, PageLoader } from '../components/Feedback.jsx';
import '../styles/pages/status.css';

const DATASET_LABELS = {
  nowPlaying: 'Cartelera nacional (en cines)', upcoming: 'Próximos estrenos', trending: 'Tendencias', catalog: 'Índice local del catálogo',
  providers: 'Disponibilidad en plataformas', cinemas: 'Cines de España', reviews: 'Reseñas', showtimes: 'Sesiones por cine',
};
const STATUS_LABEL = { ok: 'Correcto', error: 'Error', running: 'En curso' };
const fmtEvery = (min) => (min >= 1440 ? `cada ${Math.round(min / 1440)} día${min >= 2880 ? 's' : ''}` : min >= 60 ? `cada ${Math.round(min / 60)} h` : `cada ${min} min`);

function Pill({ ok, warn, children }) {
  return <span className={`st-pill ${ok ? 'is-ok' : warn ? 'is-warn' : 'is-bad'}`}><i aria-hidden="true" />{children}</span>;
}

function BackendConnect() {
  const [url, setUrl] = useState(getApiBase());
  const [test, setTest] = useState(null);
  const save = async (e) => {
    e.preventDefault();
    const clean = url.trim().replace(/\/$/, '');
    if (clean && !/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(clean)) { setTest({ ok: false, msg: 'Introduce una URL válida (http:// o https://).' }); return; }
    setApiBase(clean);
    try {
      const h = await api.health();
      setTest({ ok: true, msg: `Conectado con CineVerso API v${h.version}${h.tmdbConfigured ? ' · TMDB configurado' : ' · TMDB sin configurar'}. Recarga la página para usarlo en todas las secciones.` });
    } catch (err) { setTest({ ok: false, msg: `No se pudo conectar: ${err.message}. Revisa que el backend esté en marcha y que CORS_ORIGINS incluya ${window.location.origin}.` }); }
  };
  const reset = () => { setApiBase(''); setUrl(''); setTest({ ok: true, msg: 'Restablecido: se usa el backend del mismo origen (/api).' }); };
  return (
    <section className="st-card st-connect">
      <h2 className="display">Conectar con mi backend local</h2>
      <p className="muted">Si usas una versión desplegada de CineVerso (por ejemplo en Vercel), puedes conectarla de forma explícita con el backend que ejecutas en tu equipo. Así CineVerso AI usa <strong>tu</strong> Ollama local; las consultas nunca salen hacia proveedores externos de IA.</p>
      <form onSubmit={save} className="st-connect__form">
        <input className="input" type="url" inputMode="url" placeholder="http://localhost:8787" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="URL del backend" />
        <button className="btn btn-primary" type="submit">Probar y guardar</button>
        <button className="btn btn-ghost" type="button" onClick={reset}>Usar el predeterminado</button>
      </form>
      {test && <p className={`st-msg ${test.ok ? 'is-ok' : 'is-bad'}`} role="status">{test.msg}</p>}
      <ol className="st-steps small muted">
        <li>En tu equipo: <code>npm run dev</code> (o <code>npm start</code>) y, para la IA, <code>./scripts/setup-ollama.sh</code>.</li>
        <li>En <code>server/.env</code> añade el origen de este frontend: <code>CORS_ORIGINS={window.location.origin}</code> y reinicia.</li>
        <li>Escribe aquí la URL de tu backend (por defecto <code>http://localhost:8787</code>). Se guarda solo en este navegador.</li>
      </ol>
    </section>
  );
}

export default function Status() {
  const [state, setState] = useState({ loading: true, error: null, status: null, log: [] });
  const load = () => {
    Promise.all([api.status(), api.syncLog().catch(() => [])])
      .then(([status, log]) => setState({ loading: false, error: null, status, log: Array.isArray(log) ? log : log.entries || [] }))
      .catch((error) => setState({ loading: false, error, status: null, log: [] }));
  };
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, []);

  if (state.loading) return <PageLoader />;
  const s = state.status;
  return (
    <div className="st container">
      <header className="st-head">
        <p className="eyebrow">Transparencia</p>
        <h1 className="display st-title">Estado y actualización</h1>
        <p className="muted">Fechas reales de la última sincronización de cada fuente. Se actualiza solo cada 30 segundos.</p>
      </header>

      {state.error ? <ErrorState error={state.error} onRetry={load} /> : (
        <>
          <div className="st-grid">
            <section className="st-card">
              <h2>Fuente cinematográfica</h2>
              <Pill ok={s.tmdb?.ok} warn={s.tmdb?.configured && !s.tmdb?.ok}>{s.tmdb?.ok ? 'TMDB conectado' : s.tmdb?.configured ? 'TMDB configurado, sin respuesta' : 'TMDB sin configurar'}</Pill>
              {s.tmdb?.error && <p className="small muted">{s.tmdb.error}</p>}
            </section>
            <section className="st-card">
              <h2>CineVerso AI (local)</h2>
              <Pill ok={s.ollama?.available}>{s.ollama?.available ? `Ollama conectado (${s.ollama.models?.length || 0} modelos)` : 'Ollama no detectado'}</Pill>
              <p className="small muted">{s.ollama?.url}</p>
              <Link to="/ai" className="btn btn-ghost btn-sm">Abrir CineVerso AI</Link>
            </section>
            <section className="st-card">
              <h2>Horarios de cines</h2>
              {(s.showtimes?.providers || []).map((p) => <Pill key={p.name} ok={p.configured}>{p.name}: {p.configured ? 'configurado' : 'sin configurar'}</Pill>)}
              <p className="small muted">Sin proveedor autorizado, las sesiones se muestran como «no verificadas» con enlace a la web oficial del cine.</p>
            </section>
          </div>

          <section className="st-card">
            <h2>Datos sincronizados</h2>
            <div className="st-datasets">
              {Object.entries(s.datasets || {}).map(([k, d]) => (
                <div key={k} className={`st-dataset ${d.updatedAt ? (d.stale ? 'is-stale' : 'is-ok') : 'is-none'}`}>
                  <strong>{DATASET_LABELS[k] || k}</strong>
                  <span className="st-dataset__count">{d.count != null ? d.count.toLocaleString('es-ES') : '–'}</span>
                  <UpdatedAt iso={d.updatedAt} stale={d.stale} />
                  {d.source && <small className="muted">{d.source}</small>}
                </div>
              ))}
            </div>
          </section>

          <section className="st-card">
            <h2>Tareas automáticas</h2>
            <div className="st-table-wrap">
              <table className="st-table">
                <thead><tr><th>Tarea</th><th>Frecuencia</th><th>Última ejecución</th><th>Estado</th><th>Próxima</th></tr></thead>
                <tbody>
                  {(s.jobs || []).map((j) => (
                    <tr key={j.name}>
                      <td><strong>{j.name}</strong><small className="muted">{j.description}</small></td>
                      <td>{fmtEvery(j.everyMinutes)}</td>
                      <td>{j.lastRun ? timeAgo(j.lastRun) : 'Nunca'}</td>
                      <td><Pill ok={j.lastStatus === 'ok'} warn={j.running || j.lastStatus === 'running'}>{j.running ? 'En curso' : STATUS_LABEL[j.lastStatus] || 'Pendiente'}</Pill>{j.lastError && <small className="st-err">{j.lastError}</small>}</td>
                      <td>{j.nextRun ? new Date(j.nextRun).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="st-card">
            <h2>Registro reciente</h2>
            <ul className="st-log">
              {state.log.slice(0, 20).map((e) => (
                <li key={e.id}><Pill ok={e.status === 'ok'} warn={e.status === 'running'}>{STATUS_LABEL[e.status] || e.status}</Pill><strong>{e.job}</strong><span className="muted">{timeAgo(e.finishedAt || e.startedAt)}</span><span className="muted">{e.items ? `${e.items} elementos` : ''}</span>{e.error && <small className="st-err">{e.error}</small>}</li>
              ))}
              {!state.log.length && <li className="muted">Todavía no hay ejecuciones registradas.</li>}
            </ul>
          </section>
        </>
      )}
      <BackendConnect />
    </div>
  );
}
