import React, { useEffect, useState } from 'react';
import { timeAgo, fmtDate } from '../lib/format.js';

export default function UpdatedAt({ iso, stale = false, source, label = 'Última actualización' }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 60000); return () => clearInterval(t); }, []);
  if (!iso) return <span className="updated-at is-unknown" title="Sin fecha de sincronización">⏱ Sin datos de actualización</span>;
  return (
    <span className={`updated-at ${stale ? 'is-stale' : ''}`} title={new Date(iso).toLocaleString('es-ES')}>
      <span className="updated-dot" aria-hidden="true" />
      {label}: {timeAgo(iso)}{source ? ` · ${source}` : ''}
      {stale && <strong className="updated-stale"> · puede estar desactualizado</strong>}
    </span>
  );
}
export { fmtDate };
