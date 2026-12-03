export const fmtRating = (r) => (r || r === 0 ? Number(r).toFixed(1) : '–');
export const fmtVotes = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n ?? 0));
export const fmtRuntime = (m) => (m ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : null);
export const fmtDate = (d, opts = { day: 'numeric', month: 'long', year: 'numeric' }) => (d ? new Date(d).toLocaleDateString('es-ES', opts) : null);
export function timeAgo(iso) {
  if (!iso) return null;
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'hace unos segundos';
  const m = Math.round(s / 60); if (m < 60) return `hace ${m} minuto${m === 1 ? '' : 's'}`;
  const h = Math.round(m / 60); if (h < 24) return `hace ${h} hora${h === 1 ? '' : 's'}`;
  const d = Math.round(h / 24); return `hace ${d} día${d === 1 ? '' : 's'}`;
}
// View Transitions API (con alternativa sin animación)
export function withTransition(fn) {
  if (document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(fn);
  else fn();
}
export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const isTouch = () => window.matchMedia('(hover: none), (pointer: coarse)').matches;
