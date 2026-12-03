// fetch con timeout, reintentos con backoff exponencial y control de concurrencia/ritmo por host.
import { config } from '../config.js';

const hostState = new Map(); // host -> { active, queue, lastAt }
const LIMITS = { 'api.themoviedb.org': { concurrency: 8, minGapMs: 25 }, 'nominatim.openstreetmap.org': { concurrency: 1, minGapMs: 1100 }, default: { concurrency: 4, minGapMs: 0 } };

function slot(host) {
  const lim = LIMITS[host] || LIMITS.default;
  let st = hostState.get(host);
  if (!st) { st = { active: 0, queue: [], lastAt: 0 }; hostState.set(host, st); }
  return new Promise((resolve) => {
    const tryRun = () => {
      const wait = Math.max(0, st.lastAt + lim.minGapMs - Date.now());
      if (st.active < lim.concurrency && wait === 0) {
        st.active++; st.lastAt = Date.now();
        resolve(() => { st.active--; const n = st.queue.shift(); if (n) n(); });
      } else if (st.active < lim.concurrency) {
        setTimeout(tryRun, wait);
      } else st.queue.push(tryRun);
    };
    tryRun();
  });
}

export class HttpError extends Error {
  constructor(status, message, body) { super(message); this.status = status; this.body = body; }
}

export async function fetchJson(url, { headers = {}, method = 'GET', body, timeoutMs = 15000, retries = 2, raw = false } = {}) {
  const host = new URL(url).host;
  let attempt = 0;
  for (;;) {
    const release = await slot(host);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { method, body, headers: { 'User-Agent': config.userAgent, Accept: 'application/json', ...headers }, signal: ctrl.signal });
      if (res.status === 429 || res.status >= 500) {
        const retryAfter = Number(res.headers.get('retry-after')) || 0;
        throw Object.assign(new HttpError(res.status, `HTTP ${res.status} en ${host}`), { retryAfter });
      }
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw Object.assign(new HttpError(res.status, `HTTP ${res.status} en ${host}`, text), { noRetry: true });
      }
      return raw ? res : await res.json();
    } catch (err) {
      if (err.noRetry || attempt >= retries) throw err;
      attempt++;
      const delay = (err.retryAfter ? err.retryAfter * 1000 : 400 * 2 ** attempt) + Math.random() * 200;
      await new Promise((r) => setTimeout(r, delay));
    } finally {
      clearTimeout(timer);
      release();
    }
  }
}
