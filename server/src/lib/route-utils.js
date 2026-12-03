// Utilidades para rutas Express: envoltorio async, autenticación Bearer y manejador de errores JSON en español.
import crypto from 'node:crypto';

export const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function safeEqual(a, b) {
  const x = Buffer.from(String(a || '')); const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** Middleware: exige `Authorization: Bearer <secret>`; 403 si el secreto no está configurado. */
export function requireBearer(getSecret, envName) {
  return (req, res, next) => {
    const secret = getSecret();
    if (!secret) return res.status(403).json({ error: `Acceso deshabilitado: configura ${envName} en server/.env.` });
    const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!token || !safeEqual(token, secret)) return res.status(401).json({ error: 'Token de autorización no válido.' });
    next();
  };
}

export function errorStatus(err) {
  if (err.code === 'TMDB_NOT_CONFIGURED') return 503;
  if (err.type === 'entity.parse.failed') return 400;
  if (err.type === 'entity.too.large') return 413;
  if (err.code === 'NOT_FOUND' || err.status === 404) return 404;
  if (err.code === 'TMDB_AUTH') return 502;
  if (err.status >= 400 && err.status < 500 && err.code !== 'TMDB_ERROR') return err.status;
  if (err.code === 'TMDB_ERROR' || err.name === 'AbortError' || err.status >= 500) return 502;
  return 500;
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  const status = errorStatus(err);
  let message = err.message || 'Error interno del servidor.';
  if (err.type === 'entity.parse.failed') message = 'El cuerpo de la petición no es un JSON válido.';
  else if (err.type === 'entity.too.large') message = 'El cuerpo de la petición es demasiado grande.';
  else if (status === 500) { console.error('[error]', req.method, req.originalUrl, err); message = 'Error interno del servidor.'; }
  else if (err.name === 'AbortError') message = 'La fuente de datos tardó demasiado en responder.';
  if (res.headersSent) return res.end();
  const body = { error: message };
  if (err.code && ['TMDB_NOT_CONFIGURED', 'TMDB_AUTH', 'TMDB_ERROR', 'NOT_FOUND', 'VALIDATION'].includes(err.code)) body.code = err.code;
  res.status(status).json(body);
}
