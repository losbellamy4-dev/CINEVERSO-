# CineVerso — Contrato de API (fuente de verdad entre backend y frontend)

Backend: Express en `server/` (puerto `PORT`, por defecto **8787**), prefijo `/api`. JSON UTF-8.
Frontend: Vite + React en `web/` (puerto 5173, proxy `/api` → 8787). Imports compartidos desde `shared/`.
Persistencia: SQLite nativo de Node (`node:sqlite`) en `server/data/cineverso.db`.
Regla de oro: **nunca inventar datos**. Si una fuente falla o no está configurada, se devuelve el último dato válido
con `stale: true`, o un objeto vacío con `available: false` y `reason` legible en español.

## Tipos normalizados

```ts
MovieSummary = {
  id: number,               // TMDB id
  title: string,            // título en español (es-ES)
  originalTitle: string,
  year: number|null,
  releaseDate: string|null, // YYYY-MM-DD
  poster: string|null,      // URL completa https://image.tmdb.org/t/p/w500/...
  posterSmall: string|null, // w185
  backdrop: string|null,    // w1280
  rating: number,           // vote_average 0-10 (1 decimal)
  votes: number,            // vote_count
  genres: string[],         // nombres en español
  genreIds: number[],
  overview: string,
  popularity: number,
  originalLanguage: string,
}

Person = { id, name, photo: string|null, character?: string, job?: string, department?: string, knownFor?: string[] }

Provider = { id, name, logo: string|null, searchUrl: string|null }   // searchUrl = búsqueda pública del proveedor (de shared ES_PLATFORMS)

ProvidersES = {
  region: 'ES', available: boolean, link: string|null,   // link = página TMDB "dónde ver" (datos JustWatch)
  flatrate: Provider[], rent: Provider[], buy: Provider[], free: Provider[], ads: Provider[],
  attribution: 'Datos de disponibilidad: JustWatch vía TMDB', updatedAt: ISO
}

Review = { id, author, username, avatar|null, rating|null, date: ISO, excerpt: string (≤ 450 caracteres), url, source: 'TMDB', language }

Comment = { id, movieId, author, rating|null (1-10), text, createdAt: ISO, reports: number, status: 'visible'|'flagged'|'hidden' }

MovieDetail = MovieSummary & {
  runtime: number|null, tagline, status, countries: string[], spokenLanguages: string[],
  productionCompanies: {id,name,logo}[], directors: Person[], writers: Person[], cast: Person[] (≤ 20), 
  trailer: {key,name,site,url,embedUrl}|null, videos: [...],
  images: { backdrops: string[] (w1280), posters: string[] (w500) },
  certificationES: string|null, budget, revenue, imdbId, homepage, collection: {id,name,poster}|null,
  keywords: string[], alternativeTitles: string[],
  providers: ProvidersES, similar: MovieSummary[], recommendations: MovieSummary[],
  inCinemasES: boolean,     // aparece en now_playing región ES (TMDB)
  source: 'TMDB', updatedAt: ISO
}

Cinema = {
  id: string,               // 'osm:node:123' | 'osm:way:456' | 'wd:Q123'
  name, brand|null, operator|null, address|null, street|null, housenumber|null, postcode|null,
  city|null, province|null, region|null (comunidad autónoma), lat: number, lon: number,
  website|null, phone|null, screens|null, wheelchair|null, image|null,
  source: 'OpenStreetMap'|'Wikidata', sourceUrl: string, updatedAt: ISO,
  distanceKm?: number
}

ShowtimesResult = {
  verified: boolean, provider: string|null, updatedAt: ISO|null, date: 'YYYY-MM-DD',
  reason?: string,          // p.ej. "No hay proveedor de sesiones configurado (MOVIEGLU_* / ISAPI_KEY)."
  officialUrl: string|null, // web oficial del cine para consultar/comprar
  films: [{ title, tmdbId|null, poster|null, overview|null, runtime|null, ageRating|null,
            sessions: [{ start: ISO, language|null, format|null, bookingUrl|null }] }]
}
```

## Endpoints

| Método | Ruta | Respuesta |
|---|---|---|
| GET | `/api/health` | `{ ok: true, version }` |
| GET | `/api/status` | `{ tmdb:{configured, ok, error?}, ollama:{available,url,models[]}, showtimes:{providers:[{name,configured}]}, datasets:{ nowPlaying, upcoming, trending, catalog, providers, cinemas, reviews, showtimes }: {updatedAt, count, stale, source}, jobs:[{name, every, lastRun, lastStatus, lastError, nextRun, items}] }` |
| GET | `/api/home` | `{ hero: MovieSummary[], featured, nowPlaying, upcoming, trending, hiddenGems, classics, spanish, updatedAt: { nowPlaying, upcoming, trending } , tmdbConfigured }` (cada lista MovieSummary[]) |
| GET | `/api/movies/discover` | query: `genres` (ids coma), `yearFrom`, `yearTo`, `decade` (1990), `runtimeMin`, `runtimeMax`, `minRating`, `minVotes`, `providers` (ids coma, región ES), `monetization` (flatrate,rent,buy,free,ads), `language` (ISO 639-1 original), `country` (ISO 3166 origen), `sort` (popularity\|rating\|date\|title\|votes), `page`, `category` (slug) → `{ page, totalPages, totalResults, results: MovieSummary[] }` — siempre ≥ 1970-01-01 |
| GET | `/api/movies/:id` | `MovieDetail` |
| GET | `/api/movies/:id/providers` | `ProvidersES` |
| GET | `/api/movies/:id/reviews` | `{ external: Review[], community: Comment[], stats: { tmdbAverage, tmdbVotes, communityAverage, communityCount } }` |
| POST | `/api/movies/:id/comments` | body `{ author, rating?, text, website }` (`website` = honeypot, debe ir vacío) → `Comment` (rate limit, filtro spam) |
| POST | `/api/comments/:id/report` | body `{ reason }` → `{ ok, status }` (3 denuncias → `flagged`, oculto) |
| GET | `/api/admin/comments` | `Authorization: Bearer ADMIN_TOKEN` → `Comment[]` marcados |
| POST | `/api/admin/comments/:id/moderate` | body `{ action: 'approve'\|'hide'\|'delete' }` |
| GET | `/api/categories` | `[{ slug, name, tagline, description, icon, theme, original, cover: string|null }]` (cover = backdrop de su película más popular, cacheado) |
| GET | `/api/categories/:slug` | query `page`, `sort` → `{ category, page, totalPages, totalResults, results: MovieSummary[], people: Person[] (protagonistas frecuentes), gallery: string[] (backdrops), related: [{slug,name,icon}] }` |
| GET | `/api/search` | query `q`, `limit` → `{ query, corrected: string|null, didYouMean: string[], movies: MovieSummary[], people: Person[], categories: [{slug,name,icon}], cinemas: Cinema[], platforms: Provider[], collections: [{id,name,poster}] }` (tolerante a errores: Levenshtein + índice local FTS5 + TMDB) |
| GET | `/api/people/:id` | `{ id, name, biography, photo, birthday, placeOfBirth, department, directed: MovieSummary[], acted: MovieSummary[] }` (solo ≥ 1970) |
| GET | `/api/providers` | `Provider[]` (proveedores de streaming disponibles en ES, con logos) |
| GET | `/api/recommend` | query `genres`, `decades` (1990,2000), `runtimeMax`, `minRating`, `providers`, `exclude` (ids), `seed` → `{ pick: MovieSummary|null, results: MovieSummary[], related: MovieSummary[] }` |
| GET | `/api/cinemas` | query `q`, `city`, `province`, `region`, `postcode`, `lat`, `lon`, `radius` (km, defecto 25), `limit` → `{ count, total, updatedAt, source, stale, results: Cinema[] }` |
| GET | `/api/cinemas/regions` | `[{ region, count, provinces: [{province,count}] }]` |
| GET | `/api/cinemas/:id` | `Cinema & { showtimes: ShowtimesResult }` |
| GET | `/api/cinemas/:id/showtimes` | query `date` → `ShowtimesResult` |
| GET | `/api/geocode` | query `q` → `{ lat, lon, displayName, city, province }` (Nominatim, cacheado, solo España) |
| GET | `/api/ai/status` | `{ available, url, models: [{name,size,parameterSize,family}], selectedModel, recommendedModel, hardware: {totalMemGB, freeMemGB, cpus}, install: { linux, mac, windows, pull } }` |
| POST | `/api/ai/chat` | body `{ messages: [{role,content}], model?, context?: { route, movieId } }` → **SSE** (`text/event-stream`), eventos: `intent` `{type, params, confidence}` · `results` `{ movies?, cinemas?, people?, showtimes?, providers? }` · `action` `{ type:'navigate', to, label }` · `token` `{ text }` · `done` `{ llm: boolean, model }` · `error` `{ message }` |
| POST | `/api/ai/parse` | body `{ q }` → intent `{ type, params, confidence, source: 'rules'\|'llm' }` |
| POST | `/api/cron/:job` | `Authorization: Bearer CRON_SECRET` → ejecuta tarea (`nowplaying`, `trending`, `catalog`, `changes`, `providers`, `reviews`, `cinemas`, `all`) |
| GET | `/api/sync/log` | últimas 50 ejecuciones `{ job, startedAt, finishedAt, status, items, error }` |

### Intents de CineVerso AI (`type`)
`search_movie`, `where_to_watch`, `free_legal`, `cast`, `director_filmography`, `person_filmography`, `discover` (filtros: genres, category, decade/yearFrom/yearTo, runtimeMax, minRating, providers, onlyAvailableES), `cinemas_city` (city), `movie_in_cinema_city` (movie + city + when), `release_date`, `recommend`, `navigate` (to), `smalltalk`.

### Rutas del frontend (destinos de `action.navigate`)
`/` · `/peliculas?genres=878&yearFrom=1990&yearTo=1999&runtimeMax=120&providers=8&sort=rating&q=` · `/pelicula/:id` · `/categorias` · `/categoria/:slug` · `/cines?city=Sevilla&lat=37.38&lon=-5.98&cinema=:id` · `/donde-ver?provider=8` · `/recomendador` · `/favoritos` · `/ai` · `/persona/:id` · `/estado`
