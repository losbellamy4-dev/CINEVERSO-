import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');

const bool = (v, d = false) => (v == null || v === '' ? d : ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase()));
const list = (v) => (v ? String(v).split(',').map((s) => s.trim()).filter(Boolean) : []);

export const config = {
  port: Number(process.env.PORT || 8787),
  host: process.env.HOST || '127.0.0.1',
  env: process.env.NODE_ENV || 'development',
  dbPath: process.env.DB_PATH || path.join(ROOT, 'data', 'cineverso.db'),
  // TMDB: v3 API key o v4 Read Access Token (cualquiera de los dos)
  tmdbApiKey: process.env.TMDB_API_KEY || '',
  tmdbReadToken: process.env.TMDB_READ_TOKEN || '',
  tmdbLanguage: process.env.TMDB_LANGUAGE || 'es-ES',
  tmdbRegion: process.env.TMDB_REGION || 'ES',
  // Ollama / LM Studio (IA local)
  ollamaUrl: (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/, ''),
  ollamaModel: process.env.OLLAMA_MODEL || '',
  lmStudioUrl: (process.env.LMSTUDIO_URL || '').replace(/\/$/, ''), // p.ej. http://127.0.0.1:1234/v1
  // Proveedores de sesiones de cine (opcionales, autorizados)
  movieglu: {
    client: process.env.MOVIEGLU_CLIENT || '', apiKey: process.env.MOVIEGLU_API_KEY || '',
    authorization: process.env.MOVIEGLU_AUTHORIZATION || '', territory: process.env.MOVIEGLU_TERRITORY || 'ES',
    baseUrl: process.env.MOVIEGLU_BASE_URL || 'https://api-gate2.movieglu.com',
  },
  isapiKey: process.env.ISAPI_KEY || '', // International Showtimes API
  // Seguridad
  corsOrigins: list(process.env.CORS_ORIGINS), // orígenes extra permitidos (frontend desplegado)
  cronSecret: process.env.CRON_SECRET || '',
  adminToken: process.env.ADMIN_TOKEN || '',
  // Planificador interno
  schedulerEnabled: bool(process.env.SCHEDULER_ENABLED, true),
  overpassUrls: list(process.env.OVERPASS_URLS).length ? list(process.env.OVERPASS_URLS) : [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ],
  userAgent: process.env.HTTP_USER_AGENT || 'CineVerso/1.0 (+https://github.com/cineverso)',
};

export const isTmdbConfigured = () => Boolean(config.tmdbApiKey || config.tmdbReadToken);
