// Comentarios de la comunidad: validación, antispam, denuncias y moderación.
import crypto from 'node:crypto';
import { db, kvGet, kvSet } from '../db.js';
import { normalize } from '../lib/text.js';

db.exec(`
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, movie_id INTEGER NOT NULL, author TEXT NOT NULL, rating INTEGER,
  text TEXT NOT NULL, created_at TEXT NOT NULL, reports INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'visible', ip_hash TEXT
);
CREATE INDEX IF NOT EXISTS idx_comments_movie ON comments(movie_id, status, id DESC);
CREATE TABLE IF NOT EXISTS comment_reports (
  comment_id INTEGER NOT NULL REFERENCES comments(id) ON DELETE CASCADE, ip_hash TEXT NOT NULL,
  reason TEXT, created_at TEXT NOT NULL, PRIMARY KEY (comment_id, ip_hash)
);
`);

const REPORTS_TO_FLAG = 3;
const BANNED = ['viagra', 'cialis', 'casino online', 'porno', 'xxx', 'onlyfans', 'bitcoin gratis', 'criptomonedas gratis',
  'gana dinero rapido', 'prestamo rapido', 'apuestas online', 'seguidores gratis', 'free followers', 'click aqui'];

export class ValidationError extends Error { constructor(message, status = 400) { super(message); this.status = status; this.code = 'VALIDATION'; } }

function salt() {
  if (process.env.COMMENTS_SALT) return process.env.COMMENTS_SALT;
  let s = kvGet('comments:salt');
  if (!s) { s = crypto.randomBytes(24).toString('hex'); kvSet('comments:salt', s); }
  return s;
}
export function hashIp(ip) { return crypto.createHash('sha256').update(`${salt()}:${ip || 'desconocida'}`).digest('hex'); }

/** Valida y limpia un comentario. Devuelve { ok, value } o { ok:false, error, honeypot? } */
export function validateComment(body = {}) {
  const author = String(body.author ?? '').replace(/\s+/g, ' ').trim();
  const text = String(body.text ?? '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  const website = String(body.website ?? '').trim();
  if (website) return { ok: false, honeypot: true, error: 'No se pudo publicar el comentario.' };
  if (author.length < 2 || author.length > 40) return { ok: false, error: 'El nombre debe tener entre 2 y 40 caracteres.' };
  if (text.length < 10) return { ok: false, error: 'El comentario debe tener al menos 10 caracteres.' };
  if (text.length > 1500) return { ok: false, error: 'El comentario no puede superar los 1500 caracteres.' };
  let rating = null;
  if (body.rating !== undefined && body.rating !== null && body.rating !== '') {
    rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 10) return { ok: false, error: 'La puntuación debe ser un número entero entre 1 y 10.' };
  }
  const spam = spamReason(`${author}\n${text}`);
  if (spam) return { ok: false, error: spam };
  return { ok: true, value: { author, text, rating } };
}

export function spamReason(s) {
  const links = (s.match(/(https?:\/\/|www\.)/gi) || []).length;
  if (links >= 3) return 'El comentario contiene demasiados enlaces.';
  if (/(.)\1{9,}/u.test(s)) return 'El comentario contiene demasiados caracteres repetidos.';
  const letters = s.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g, '');
  if (letters.length > 25 && letters.replace(/[^A-ZÁÉÍÓÚÜÑ]/g, '').length / letters.length > 0.7) return 'Por favor, no escribas todo en mayúsculas.';
  const n = ` ${normalize(s)} `;
  if (BANNED.some((w) => n.includes(` ${normalize(w)} `))) return 'El comentario parece spam y no se ha publicado.';
  return null;
}

const toComment = (r) => r && ({ id: r.id, movieId: r.movie_id, author: r.author, rating: r.rating ?? null, text: r.text,
  createdAt: r.created_at, reports: r.reports, status: r.status });

export function createComment(movieId, body, ip) {
  const id = Number(movieId);
  if (!Number.isInteger(id) || id <= 0) throw new ValidationError('Identificador de película no válido.');
  const v = validateComment(body);
  if (!v.ok) throw Object.assign(new ValidationError(v.error), { honeypot: Boolean(v.honeypot) });
  const ipHash = hashIp(ip);
  const dup = db.prepare('SELECT id FROM comments WHERE movie_id = ? AND ip_hash = ? AND text = ?').get(id, ipHash, v.value.text);
  if (dup) throw new ValidationError('Ya has publicado este mismo comentario.', 409);
  const r = db.prepare('INSERT INTO comments(movie_id, author, rating, text, created_at, ip_hash) VALUES(?, ?, ?, ?, ?, ?)')
    .run(id, v.value.author, v.value.rating, v.value.text, new Date().toISOString(), ipHash);
  return toComment(db.prepare('SELECT * FROM comments WHERE id = ?').get(Number(r.lastInsertRowid)));
}

export function listComments(movieId, limit = 100) {
  return db.prepare("SELECT * FROM comments WHERE movie_id = ? AND status = 'visible' ORDER BY id DESC LIMIT ?").all(Number(movieId), limit).map(toComment);
}

export function commentStats(movieId) {
  const r = db.prepare("SELECT COUNT(*) AS c, AVG(rating) AS avg FROM comments WHERE movie_id = ? AND status = 'visible'").get(Number(movieId));
  const rated = db.prepare("SELECT COUNT(*) AS c FROM comments WHERE movie_id = ? AND status = 'visible' AND rating IS NOT NULL").get(Number(movieId));
  return { communityAverage: rated.c ? Math.round(r.avg * 10) / 10 : null, communityCount: r.c };
}

export function reportComment(commentId, ip, reason = '') {
  const c = db.prepare('SELECT * FROM comments WHERE id = ?').get(Number(commentId));
  if (!c) throw Object.assign(new Error('Comentario no encontrado.'), { status: 404, code: 'NOT_FOUND' });
  const ipHash = hashIp(ip);
  const ins = db.prepare('INSERT OR IGNORE INTO comment_reports(comment_id, ip_hash, reason, created_at) VALUES(?, ?, ?, ?)')
    .run(c.id, ipHash, String(reason || '').slice(0, 300), new Date().toISOString());
  if (!ins.changes) return { ok: true, status: c.status, duplicate: true };
  const reports = c.reports + 1;
  const status = c.status === 'visible' && reports >= REPORTS_TO_FLAG ? 'flagged' : c.status;
  db.prepare('UPDATE comments SET reports = ?, status = ? WHERE id = ?').run(reports, status, c.id);
  return { ok: true, status };
}

export function listModeration({ all = false } = {}) {
  const sql = all ? 'SELECT * FROM comments ORDER BY id DESC LIMIT 500'
    : "SELECT * FROM comments WHERE status IN ('flagged', 'hidden') OR reports > 0 ORDER BY (status = 'flagged') DESC, reports DESC, id DESC LIMIT 500";
  return db.prepare(sql).all().map(toComment);
}

export function moderateComment(commentId, action) {
  const c = db.prepare('SELECT * FROM comments WHERE id = ?').get(Number(commentId));
  if (!c) throw Object.assign(new Error('Comentario no encontrado.'), { status: 404, code: 'NOT_FOUND' });
  if (action === 'approve') {
    db.prepare("UPDATE comments SET status = 'visible', reports = 0 WHERE id = ?").run(c.id);
    db.prepare('DELETE FROM comment_reports WHERE comment_id = ?').run(c.id);
    return { ok: true, status: 'visible' };
  }
  if (action === 'hide') { db.prepare("UPDATE comments SET status = 'hidden' WHERE id = ?").run(c.id); return { ok: true, status: 'hidden' }; }
  if (action === 'delete') {
    db.prepare('DELETE FROM comment_reports WHERE comment_id = ?').run(c.id);
    db.prepare('DELETE FROM comments WHERE id = ?').run(c.id);
    return { ok: true, status: 'deleted' };
  }
  throw new ValidationError("Acción no válida: usa 'approve', 'hide' o 'delete'.");
}
