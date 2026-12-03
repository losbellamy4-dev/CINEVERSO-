// Capa SQLite (node:sqlite, sin dependencias nativas). Cada servicio crea sus tablas con db.exec(...)
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
export const db = new DatabaseSync(config.dbPath);
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS http_cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, fetched_at INTEGER NOT NULL, ttl INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sync_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, job TEXT NOT NULL, started_at TEXT NOT NULL, finished_at TEXT,
  status TEXT NOT NULL DEFAULT 'running', items INTEGER DEFAULT 0, error TEXT, details TEXT
);
CREATE INDEX IF NOT EXISTS idx_sync_log_job ON sync_log(job, id DESC);
`);

// ── KV (estado de sincronización, cursores, marcas de actualización) ──
export function kvGet(key, fallback = null) {
  const row = db.prepare('SELECT value FROM kv WHERE key = ?').get(key);
  if (!row) return fallback;
  try { return JSON.parse(row.value); } catch { return fallback; }
}
export function kvSet(key, value) {
  db.prepare('INSERT INTO kv(key, value, updated_at) VALUES(?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .run(key, JSON.stringify(value), new Date().toISOString());
}
export function kvUpdatedAt(key) {
  return db.prepare('SELECT updated_at FROM kv WHERE key = ?').get(key)?.updated_at || null;
}

// ── Caché HTTP persistente con stale-while-error ──
// Devuelve { value, fetchedAt, stale }. Si fetcher falla y hay copia previa → la devuelve con stale:true.
export async function cached(key, ttlSeconds, fetcher) {
  const row = db.prepare('SELECT value, fetched_at, ttl FROM http_cache WHERE key = ?').get(key);
  const now = Date.now();
  if (row && now - row.fetched_at < row.ttl * 1000) {
    return { value: JSON.parse(row.value), fetchedAt: new Date(row.fetched_at).toISOString(), stale: false };
  }
  try {
    const value = await fetcher();
    db.prepare('INSERT INTO http_cache(key, value, fetched_at, ttl) VALUES(?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, fetched_at=excluded.fetched_at, ttl=excluded.ttl')
      .run(key, JSON.stringify(value), now, ttlSeconds);
    return { value, fetchedAt: new Date(now).toISOString(), stale: false };
  } catch (err) {
    if (row) return { value: JSON.parse(row.value), fetchedAt: new Date(row.fetched_at).toISOString(), stale: true, error: err.message };
    throw err;
  }
}
export function cacheInvalidate(prefix) {
  db.prepare('DELETE FROM http_cache WHERE key LIKE ?').run(`${prefix}%`);
}

// ── Registro de sincronizaciones ──
export function logStart(job) {
  const r = db.prepare('INSERT INTO sync_log(job, started_at) VALUES(?, ?)').run(job, new Date().toISOString());
  return Number(r.lastInsertRowid);
}
export function logEnd(id, { status = 'ok', items = 0, error = null, details = null } = {}) {
  db.prepare('UPDATE sync_log SET finished_at = ?, status = ?, items = ?, error = ?, details = ? WHERE id = ?')
    .run(new Date().toISOString(), status, items, error, details ? JSON.stringify(details) : null, id);
}
export function lastRun(job) {
  return db.prepare('SELECT * FROM sync_log WHERE job = ? ORDER BY id DESC LIMIT 1').get(job) || null;
}
export function lastSuccess(job) {
  return db.prepare("SELECT * FROM sync_log WHERE job = ? AND status = 'ok' ORDER BY id DESC LIMIT 1").get(job) || null;
}
export function recentLog(limit = 50) {
  return db.prepare('SELECT * FROM sync_log ORDER BY id DESC LIMIT ?').all(limit);
}
