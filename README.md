# CINEVERSO · Tu universo de cine

Plataforma cinematográfica completa: catálogo desde 1970 (TMDB), buscador tolerante a errores, 35 categorías con identidad
visual propia, **Cines en España** con mapa interactivo, carteleras/horarios **verificables**, **¿Dónde ver?** para España,
reseñas con fuente, recomendador «¿Qué vemos hoy?», favoritos persistentes y **CineVerso AI**, una IA que se ejecuta
**en local** con Ollama (o LM Studio) y consulta los datos reales de la aplicación.

> Regla de diseño: **nada de datos inventados**. Si una fuente no está configurada o falla, la interfaz lo dice
> (y conserva el último dato válido marcado como «puede estar desactualizado»).

## Arquitectura

```
web/      Frontend React 18 + Vite (SPA). Leaflet + MarkerCluster para el mapa. View Transitions API.
server/   Backend Node 22 + Express. SQLite nativo (node:sqlite) → server/data/cineverso.db
          ├─ services/tmdb.js, movies.js      catálogo, fichas, búsqueda difusa, recomendador, categorías
          ├─ services/catalog.js               tareas de sincronización incremental (scheduler interno)
          ├─ services/cinemas.js               cines de España (OpenStreetMap/Overpass + Wikidata)
          ├─ services/showtimes.js             sesiones: MovieGlu / International Showtimes (APIs autorizadas)
          ├─ services/ollama.js, intent.js, assistant.js   CineVerso AI local (Ollama / LM Studio)
          └─ services/comments.js              opiniones de la comunidad con moderación y antispam
shared/   categories.js (35 categorías, plataformas ES, géneros) compartido por backend y frontend
docs/     API.md (contrato de API) · FRONTEND.md (guía de componentes)
scripts/  setup-ollama.sh / setup-ollama.ps1
```

Las claves de API viven **solo en el backend** (`server/.env`). El frontend nunca habla directamente con TMDB ni con Ollama.

## Puesta en marcha (local, todo incluido)

Requisitos: **Node.js ≥ 22.13** (usa `node:sqlite`, sin dependencias nativas).

```bash
npm install
cp server/.env.example server/.env      # añade TMDB_API_KEY (gratis en https://www.themoviedb.org/settings/api)
npm run dev                              # API en http://127.0.0.1:8787 · web en http://localhost:5173
```

Producción en un solo proceso (el backend sirve el frontend compilado):

```bash
npm run build && npm start               # http://127.0.0.1:8787
```

Con Docker (CineVerso + Ollama en la misma máquina): `docker compose up -d` y después
`docker compose exec ollama ollama pull llama3.2:3b`.

## Variables de entorno (server/.env)

| Variable | Para qué | Obligatoria |
|---|---|---|
| `TMDB_API_KEY` o `TMDB_READ_TOKEN` | Catálogo, fichas, reparto, tráileres, reseñas, proveedores ES, carteleras nacionales | **Sí** (sin ella no se muestran películas) |
| `OLLAMA_URL`, `OLLAMA_MODEL` | IA local (por defecto `http://127.0.0.1:11434`; el modelo se elige según la RAM si no se indica) | No |
| `LMSTUDIO_URL` | Alternativa a Ollama (API compatible OpenAI, p. ej. `http://127.0.0.1:1234/v1`) | No |
| `MOVIEGLU_CLIENT`, `MOVIEGLU_API_KEY`, `MOVIEGLU_AUTHORIZATION`, `MOVIEGLU_TERRITORY` | Horarios reales por cine (MovieGlu) | No |
| `ISAPI_KEY` | Horarios reales por cine (International Showtimes API) | No |
| `CORS_ORIGINS` | Orígenes del frontend desplegado autorizados a usar este backend | No |
| `CRON_SECRET` | Protege `POST /api/cron/:job` (para cron externo / Vercel) | No |
| `ADMIN_TOKEN` | Moderación de comentarios (`/api/admin/comments`) | No |
| `SCHEDULER_ENABLED` | Planificador interno (por defecto `true`) | No |
| `OVERPASS_URLS` | Servidores Overpass para sincronizar cines desde OpenStreetMap | No |

## CineVerso AI (IA local)

```bash
./scripts/setup-ollama.sh          # Linux/macOS: instala Ollama si falta, lo arranca y descarga un modelo según tu RAM
# Windows: powershell -ExecutionPolicy Bypass -File scripts/setup-ollama.ps1
```

- El backend detecta Ollama (`/api/ai/status`), lista los modelos y elige uno (o `OLLAMA_MODEL`).
- Flujo de cada pregunta: **intención** (analizador en español: títulos con erratas, géneros, décadas, duración,
  plataformas, ciudades) → **herramientas** sobre datos reales (TMDB, proveedores ES, cines, sesiones) → **respuesta**
  generada en streaming por el modelo local usando solo esos datos → **acciones de navegación** que ejecuta el
  frontend (abrir Terror, Favoritos, el mapa centrado en Sevilla, resultados filtrados…).
- Sin Ollama, el asistente lo indica claramente, muestra instrucciones de instalación y responde con el motor de
  búsqueda de CineVerso **sin IA generativa** (no se simula).
- Las consultas nunca se envían a proveedores externos de IA.

**Despliegue público:** una web en Vercel no puede usar el Ollama de tu ordenador. Opciones: (1) ejecutar todo en local;
(2) backend + Ollama en un servidor propio y el frontend apuntando a él (`VITE_API_BASE` al compilar); (3) frontend
desplegado que se conecta de forma explícita a tu backend local desde **/estado → «Conectar con mi backend local»**
(añade el origen del frontend a `CORS_ORIGINS`). En los casos 1 y 3 la IA solo está disponible para quien ejecute el backend.

## Actualización automática

El backend incluye un planificador (sin intervención manual) que registra cada ejecución en `sync_log`:

| Tarea | Frecuencia | Qué hace |
|---|---|---|
| `nowplaying` | 30 min | Cartelera nacional (now playing ES) y próximos estrenos ES |
| `trending` | 60 min | Tendencias |
| `catalog` | 24 h | Importación incremental del catálogo desde 1970 (cursor año/página, sin duplicados) al índice local |
| `changes` | 24 h | Cambios de TMDB (fichas modificadas) → invalida/actualiza caché |
| `providers` | 24 h | Disponibilidad en plataformas (España) |
| `reviews` | 12 h | Reseñas de películas en cartelera |
| `cinemas` | 7 días | Cines de España (OpenStreetMap + Wikidata) |
| sesiones | bajo demanda, caché 20 min | Horarios por cine si hay proveedor autorizado |

Las páginas muestran «Última actualización: hace X minutos» con la fecha real de sincronización. Estado completo en
`/estado` (y `GET /api/status`). Para cron externo (p. ej. Vercel Schedules/Cron o crontab):
`curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://tu-backend/api/cron/all`. Ejecución manual: `npm run sync`.

## Fuentes de datos

- **TMDB** (catálogo, imágenes, reparto, tráileres, reseñas, carteleras ES). «Este producto usa la API de TMDB pero no está respaldado ni certificado por TMDB».
- **JustWatch vía TMDB** (disponibilidad en plataformas en España). Los botones «Buscar en…» abren la búsqueda pública de cada plataforma.
- **OpenStreetMap** (Overpass) y **Wikidata** (cines y ubicaciones). Geocodificación: Nominatim.
- **Horarios**: no existe una API pública gratuita con sesiones de todos los cines de España. CineVerso integra
  MovieGlu e International Showtimes (APIs comerciales autorizadas). Sin ellas, cada cine muestra «Horarios no
  verificados» y enlaza a su web oficial: **nunca se inventan sesiones**. No se hace scraping.

## Pruebas

```bash
npm test          # node:test — búsqueda difusa, intenciones de la IA, comentarios, API
```
