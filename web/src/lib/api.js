// Cliente de la API de CineVerso. La URL base es configurable de forma explícita:
//  - VITE_API_BASE en build (p.ej. frontend desplegado en Vercel apuntando a un backend propio), o
//  - localStorage 'cv_api_base' (pantalla /estado → "Conectar con mi backend local"), o
//  - mismo origen (/api) por defecto.
const envBase = import.meta.env.VITE_API_BASE || '';
export function getApiBase() {
  try { return (localStorage.getItem('cv_api_base') || envBase || '').replace(/\/$/, ''); } catch { return envBase; }
}
export function setApiBase(url) {
  if (url) localStorage.setItem('cv_api_base', url.replace(/\/$/, ''));
  else localStorage.removeItem('cv_api_base');
}

export class ApiError extends Error {
  constructor(message, status, code) { super(message); this.status = status; this.code = code; }
}

const memo = new Map(); // caché en memoria de la sesión (GET)
export async function apiGet(path, params, { cache = true, signal } = {}) {
  const qs = params ? '?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)).map(([k, v]) => [k, Array.isArray(v) ? v.join(',') : String(v)])).toString() : '';
  const url = `${getApiBase()}/api${path}${qs === '?' ? '' : qs}`;
  if (cache && memo.has(url)) return memo.get(url);
  const p = fetch(url, { signal, headers: { Accept: 'application/json' } }).then(async (res) => {
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(data.error || `Error ${res.status}`, res.status, data.code);
    return data;
  });
  if (cache) { memo.set(url, p); p.catch(() => memo.delete(url)); setTimeout(() => memo.delete(url), 5 * 60 * 1000); }
  return p;
}
export async function apiPost(path, body) {
  const res = await fetch(`${getApiBase()}/api${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || `Error ${res.status}`, res.status, data.code);
  return data;
}

export const api = {
  health: () => apiGet('/health', null, { cache: false }),
  status: () => apiGet('/status', null, { cache: false }),
  home: () => apiGet('/home'),
  discover: (params, opts) => apiGet('/movies/discover', params, opts),
  movie: (id) => apiGet(`/movies/${id}`),
  providers: (id) => apiGet(`/movies/${id}/providers`),
  reviews: (id) => apiGet(`/movies/${id}/reviews`, null, { cache: false }),
  comment: (id, body) => apiPost(`/movies/${id}/comments`, body),
  report: (commentId, reason) => apiPost(`/comments/${commentId}/report`, { reason }),
  categories: () => apiGet('/categories'),
  category: (slug, params) => apiGet(`/categories/${slug}`, params),
  search: (q, opts) => apiGet('/search', { q, limit: opts?.limit }, { signal: opts?.signal }),
  person: (id) => apiGet(`/people/${id}`),
  platforms: () => apiGet('/providers'),
  recommend: (params) => apiGet('/recommend', params, { cache: false }),
  cinemas: (params, opts) => apiGet('/cinemas', params, opts),
  regions: () => apiGet('/cinemas/regions'),
  cinema: (id) => apiGet(`/cinemas/${encodeURIComponent(id)}`, null, { cache: false }),
  showtimes: (id, date) => apiGet(`/cinemas/${encodeURIComponent(id)}/showtimes`, { date }, { cache: false }),
  geocode: (q) => apiGet('/geocode', { q }),
  aiStatus: () => apiGet('/ai/status', null, { cache: false }),
  syncLog: () => apiGet('/sync/log', null, { cache: false }),
};

/**
 * Chat SSE con CineVerso AI. handlers: { onIntent, onResults, onAction, onToken, onDone, onError }
 * Devuelve una función abort().
 */
export function streamChat({ messages, model, context }, handlers = {}) {
  const ctrl = new AbortController();
  (async () => {
    try {
      const res = await fetch(`${getApiBase()}/api/ai/chat`, {
        method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify({ messages, model, context }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Error ${res.status}`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          const chunk = buf.slice(0, idx); buf = buf.slice(idx + 2);
          let event = 'message', data = '';
          for (const line of chunk.split('\n')) {
            if (line.startsWith('event:')) event = line.slice(6).trim();
            else if (line.startsWith('data:')) data += line.slice(5).trim();
          }
          if (!data) continue;
          let payload; try { payload = JSON.parse(data); } catch { payload = { text: data }; }
          const h = { intent: handlers.onIntent, results: handlers.onResults, action: handlers.onAction, token: handlers.onToken, done: handlers.onDone, error: handlers.onError }[event];
          h?.(payload);
        }
      }
    } catch (err) {
      if (err.name !== 'AbortError') handlers.onError?.({ message: err.message || 'Error de conexión con CineVerso AI' });
    }
  })();
  return () => ctrl.abort();
}
