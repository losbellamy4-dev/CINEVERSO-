import React from 'react';
import UpdatedAt from './UpdatedAt.jsx';
import '../styles/components/watch-providers.css';

// Grupos de monetización (datos JustWatch vía TMDB, región ES)
const GROUPS = [
  { key: 'flatrate', label: 'Suscripción', hint: 'Incluida en la cuota de la plataforma', icon: '📺' },
  { key: 'free', label: 'Gratis', hint: 'Gratis y legal', icon: '🎁' },
  { key: 'ads', label: 'Con anuncios', hint: 'Gratis con publicidad', icon: '📣' },
  { key: 'rent', label: 'Alquiler', hint: 'Alquiler digital por tiempo limitado', icon: '⏳' },
  { key: 'buy', label: 'Compra', hint: 'Compra digital', icon: '🛒' },
];

function buildSearchUrl(provider, title) {
  const url = provider?.searchUrl;
  if (!url) return null;
  // Si la URL de búsqueda termina en un parámetro vacío (p.ej. "?q="), añadimos el título.
  return /[=]$/.test(url) && title ? url + encodeURIComponent(title) : url;
}

/**
 * <WatchProviders providers={ProvidersES} title="Título" />
 * Muestra solo lo que devuelve la API. Si no hay datos, lo dice con honestidad.
 */
export default function WatchProviders({ providers, title, compact = false }) {
  const groups = GROUPS.map((g) => ({ ...g, items: Array.isArray(providers?.[g.key]) ? providers[g.key] : [] })).filter((g) => g.items.length);
  const hasData = Boolean(providers) && groups.length > 0;

  return (
    <div className={`wp ${compact ? 'is-compact' : ''}`}>
      <div className="wp-head">
        <p className="wp-region"><span aria-hidden="true">🇪🇸</span> Disponibilidad para España</p>
        {providers?.updatedAt && <UpdatedAt iso={providers.updatedAt} source="JustWatch vía TMDB" />}
      </div>

      {!hasData ? (
        <div className="wp-empty" role="status">
          <span className="wp-empty-icon" aria-hidden="true">📡</span>
          <div>
            <p className="wp-empty-title">No hay datos de disponibilidad en plataformas para España</p>
            <p className="muted wp-empty-text">
              {providers?.reason || 'Puede que esta película no esté en ninguna plataforma española ahora mismo, o que la fuente aún no tenga datos.'}
            </p>
            {providers?.link && (
              <a className="btn btn-ghost btn-sm" href={providers.link} target="_blank" rel="noopener noreferrer">Consultar en TMDB ↗</a>
            )}
          </div>
        </div>
      ) : (
        <div className="wp-groups">
          {groups.map((g) => (
            <section key={g.key} className={`wp-group wp-group--${g.key}`} aria-label={g.label}>
              <header className="wp-group-head">
                <span className="wp-group-icon" aria-hidden="true">{g.icon}</span>
                <div>
                  <h3 className="wp-group-title">{g.label}</h3>
                  <p className="wp-group-hint">{g.hint}</p>
                </div>
                <span className="wp-group-count">{g.items.length}</span>
              </header>
              <ul className="wp-list">
                {g.items.map((p) => {
                  const href = buildSearchUrl(p, title);
                  return (
                    <li key={`${g.key}-${p.id}`} className="wp-item">
                      <div className="wp-logo">
                        {p.logo ? <img src={p.logo} alt="" loading="lazy" decoding="async" /> : <span aria-hidden="true">{(p.name || '?').slice(0, 2)}</span>}
                      </div>
                      <div className="wp-info">
                        <p className="wp-name">{p.name}</p>
                        {href ? (
                          <a className="wp-link" href={href} target="_blank" rel="noopener noreferrer">
                            Buscar en {p.name} <span aria-hidden="true">↗</span>
                          </a>
                        ) : providers.link ? (
                          <a className="wp-link is-muted" href={providers.link} target="_blank" rel="noopener noreferrer">Ver en TMDB ↗</a>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      <footer className="wp-foot">
        {hasData && providers?.link && (
          <a className="btn btn-glass btn-sm" href={providers.link} target="_blank" rel="noopener noreferrer">Ver todas las opciones ↗</a>
        )}
        <p className="wp-attr">{providers?.attribution || 'Datos de disponibilidad: JustWatch vía TMDB'}. La disponibilidad puede cambiar; confirma en cada plataforma.</p>
      </footer>
    </div>
  );
}
