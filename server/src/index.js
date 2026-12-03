// CineVerso API — servidor Express (TMDB + índice local + comunidad + tareas programadas).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import { config, isTmdbConfigured, ROOT } from './config.js';
import { startScheduler, stopScheduler } from './jobs/registry.js';
import { errorHandler } from './lib/route-utils.js';
import './services/catalog.js';
import homeRouter from './routes/home.js';
import moviesRouter from './routes/movies.js';
import commentsRouter from './routes/comments.js';
import searchRouter from './routes/search.js';
import categoriesRouter from './routes/categories.js';
import peopleRouter from './routes/people.js';
import providersRouter from './routes/providers.js';
import recommendRouter from './routes/recommend.js';
import statusRouter from './routes/status.js';
import cronRouter from './routes/cron.js';

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
export const VERSION = pkg.version || '1.0.0';

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', process.env.TRUST_PROXY ? (Number.isNaN(Number(process.env.TRUST_PROXY)) ? process.env.TRUST_PROXY : Number(process.env.TRUST_PROXY)) : 'loopback');

app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' }, crossOriginEmbedderPolicy: false }));
app.use(compression());

// Private Network Access (Chrome): permite que una web pública llame a la API en localhost
app.use((req, res, next) => {
  if (req.headers['access-control-request-private-network']) res.setHeader('Access-Control-Allow-Private-Network', 'true');
  next();
});

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
app.use(cors((req, cb) => {
  const origin = req.header('Origin');
  let allow = false;
  if (!origin) allow = true;
  else {
    try {
      const u = new URL(origin);
      if (LOCAL_HOSTS.has(u.hostname)) allow = true;
      else if (u.host === req.headers.host) allow = true; // mismo origen
      else if (config.corsOrigins.includes(origin) || config.corsOrigins.includes(u.host)) allow = true;
    } catch { allow = false; }
  }
  cb(null, { origin: allow ? (origin || true) : false, maxAge: 600, methods: ['GET', 'POST', 'OPTIONS'], allowedHeaders: ['Content-Type', 'Authorization'] });
}));

app.use(express.json({ limit: '50kb' }));
app.use('/api', rateLimit({
  windowMs: 60 * 1000, limit: Number(process.env.API_RATE_LIMIT || 300), standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Demasiadas peticiones. Espera un momento y vuelve a intentarlo.' },
}));

app.get('/api/health', (req, res) => res.json({ ok: true, version: VERSION, tmdbConfigured: isTmdbConfigured() }));
app.use('/api/home', homeRouter);
app.use('/api/movies', moviesRouter);
app.use('/api/search', searchRouter);
app.use('/api/categories', categoriesRouter);
app.use('/api/people', peopleRouter);
app.use('/api/providers', providersRouter);
app.use('/api/recommend', recommendRouter);
app.use('/api/status', statusRouter);
app.use('/api', commentsRouter);
app.use('/api', cronRouter);

// Módulos de otros equipos (cines, IA, geocodificación): opcionales, el servidor arranca aunque falten.
async function mountOptional(mount, modPath) {
  try {
    const mod = await import(modPath);
    if (!mod.default) throw new Error('el módulo no exporta un Router por defecto');
    app.use(mount, mod.default);
    return true;
  } catch (err) {
    console.warn(`[api] ${mount} no disponible: ${err.message}`);
    app.use(mount, (req, res) => res.status(503).json({ error: `El servicio ${mount} no está disponible en este servidor.` }));
    return false;
  }
}
await mountOptional('/api/cinemas', './routes/cinemas.js');
await mountOptional('/api/ai', './routes/ai.js');
await mountOptional('/api/geocode', './routes/geocode.js');
try { await import('./jobs/cinemas-job.js'); } catch (err) { console.warn(`[jobs] cinemas-job no disponible: ${err.message}`); }

app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta de la API no encontrada.' }));

// Frontend compilado (producción): web/dist con fallback SPA
const WEB_DIST = path.resolve(ROOT, '..', 'web', 'dist');
if (fs.existsSync(path.join(WEB_DIST, 'index.html')) && process.env.SERVE_WEB !== '0') {
  app.use(express.static(WEB_DIST, { index: false, maxAge: '1h', setHeaders: (res, p) => { if (/[\\/]assets[\\/]/.test(p)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'); } }));
  app.get(/^\/(?!api(\/|$)).*/, (req, res) => res.sendFile(path.join(WEB_DIST, 'index.html')));
}

app.use(errorHandler);

export function start({ port = config.port, host = config.host } = {}) {
  const server = app.listen(port, host, () => {
    const url = `http://${host === '0.0.0.0' ? 'localhost' : host}:${server.address().port}`;
    const lines = [
      '',
      '  ╔══════════════════════════════════════════════╗',
      `  ║  CineVerso API v${VERSION.padEnd(29)}║`,
      '  ╚══════════════════════════════════════════════╝',
      `  Escuchando en:   ${url}  (estado: ${url}/api/status)`,
      isTmdbConfigured()
        ? '  TMDB:            configurado ✓'
        : '  TMDB:            NO configurado ✗ → añade TMDB_API_KEY o TMDB_READ_TOKEN en server/.env\n                   (gratis en https://www.themoviedb.org/settings/api) y reinicia.',
      `  Ollama (IA):     ${config.ollamaUrl}${config.ollamaModel ? ` · modelo ${config.ollamaModel}` : ''}`,
      `  Planificador:    ${config.schedulerEnabled ? 'activado' : 'desactivado (SCHEDULER_ENABLED=false)'}`,
      `  Base de datos:   ${config.dbPath}`,
      '',
    ];
    console.log(lines.join('\n'));
  });
  if (config.schedulerEnabled) startScheduler();
  const shutdown = () => { stopScheduler(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  return server;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) start();
