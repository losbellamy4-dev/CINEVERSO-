import React from 'react';
import { Link } from 'react-router-dom';

export function PageLoader() {
  return (
    <div className="page-loader" role="status" aria-live="polite">
      <div className="reel" aria-hidden="true"><span /><span /><span /><span /><span /></div>
      <p className="muted">Cargando escena…</p>
    </div>
  );
}

export function Skeleton({ w = '100%', h = 16, radius = 10, className = '' }) {
  return <span className={`skeleton ${className}`} style={{ width: w, height: h, borderRadius: radius }} aria-hidden="true" />;
}

export function EmptyState({ icon = '🎬', title, text, action }) {
  return (
    <div className="empty-state">
      <div className="empty-icon" aria-hidden="true">{icon}</div>
      {title && <h3>{title}</h3>}
      {text && <p className="muted">{text}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry, compact = false }) {
  const code = error?.code;
  if (code === 'TMDB_NOT_CONFIGURED') {
    return (
      <div className={`error-state is-config ${compact ? 'is-compact' : ''}`} role="alert">
        <div className="empty-icon" aria-hidden="true">🔑</div>
        <h3>Falta conectar la fuente cinematográfica (TMDB)</h3>
        <p className="muted">Los datos de películas proceden de la API oficial de TMDB. Añade tu clave gratuita en <code>server/.env</code> y reinicia el backend. CineVerso no muestra datos inventados mientras tanto.</p>
        <pre className="code-block">TMDB_API_KEY=tu_clave_v3{'\n'}# o bien{'\n'}TMDB_READ_TOKEN=tu_token_v4</pre>
        <p className="muted small">Consíguela en <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener noreferrer">themoviedb.org/settings/api</a> · <Link to="/estado">Ver estado del sistema</Link></p>
      </div>
    );
  }
  return (
    <div className={`error-state ${compact ? 'is-compact' : ''}`} role="alert">
      <div className="empty-icon" aria-hidden="true">⚠️</div>
      <h3>No se han podido cargar los datos</h3>
      <p className="muted">{error?.message || 'Error desconocido'}{error?.status === 0 || /fetch/i.test(error?.message || '') ? ' — ¿Está el backend de CineVerso en marcha?' : ''}</p>
      {onRetry && <button className="btn btn-ghost" onClick={onRetry}>Reintentar</button>}
    </div>
  );
}
