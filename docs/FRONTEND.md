# CineVerso — Guía de frontend (contrato entre agentes)

Stack: React 18 + react-router-dom 6 + Vite, JavaScript (JSX), sin librerías de UI. Leaflet + leaflet.markercluster instalados.
Alias: `@shared/categories.js` → `shared/categories.js` (CATEGORIES, CATEGORY_BY_SLUG, CATEGORY_SYNONYMS, TMDB_GENRES, ES_PLATFORMS).
API: `import { api, streamChat, getApiBase, setApiBase, ApiError } from '../lib/api.js'` (ver docs/API.md para formas de datos).
Estado: `import { store, useStore, useFavorite } from '../lib/store.js'` → `useStore()` = `{ favorites: MovieSummary[], seen: MovieSummary[] }`, `store.toggleFavorite(movie)`, `store.toggleSeen(movie)`, `store.isSeen(id)`, `store.removeFavorite(id)`.
Formato: `import { fmtRating, fmtVotes, fmtRuntime, fmtDate, timeAgo, withTransition, prefersReducedMotion, isTouch } from '../lib/format.js'`.

## Componentes compartidos (los escribe el líder; úsalos, NO los reescribas)
- `components/MovieCard.jsx` → `<MovieCard movie={MovieSummary} size="sm|md|lg" rank={n?} />` — tilt 3D, revelado al hover (título, nota, botones Ficha / ♥ / Visto), clic → ficha con View Transition (`view-transition-name: poster-<id>`), en táctil 1er toque revela y 2º abre.
- `components/MovieRow.jsx` → `<MovieRow title eyebrow? subtitle? movies={[]} loading={bool} to="/ruta-ver-todo"? updatedAt={iso?} stale={bool?} size="md" ranked={bool?} />` carrusel horizontal con flechas y scroll-snap.
- `components/MovieGrid.jsx` → `<MovieGrid movies={[]} loading={bool} skeleton={12} size="md" />` rejilla responsive.
- `components/Feedback.jsx` → `PageLoader`, `Skeleton({w,h,radius})`, `ErrorState({ error, onRetry })` (muestra instrucciones si `error.code === 'TMDB_NOT_CONFIGURED'`), `EmptyState({ icon, title, text, action })`.
- `components/UpdatedAt.jsx` → `<UpdatedAt iso={..} stale={bool} source="TMDB" />` → «Última actualización: hace 12 minutos».
- `components/FavButton.jsx` → `<FavButton movie={m} withLabel? />` (botón corazón animado).
- `components/Section.jsx` → `<Section eyebrow title subtitle action={<Link/>} id>{children}</Section>`.
- `hooks/useTilt.js` → `const ref = useTilt({ max: 10, scale: 1.04, glare: true })` (desactivado en táctil / movimiento reducido).
- `hooks/useInView.js` → `const [ref, inView] = useInView({ once: true })`; o clase CSS `.reveal` + `data-inview` automático vía `<Reveal>` de `components/Reveal.jsx` (`<Reveal as="div" delay={ms}>`).
- `hooks/useMagnetic.js` → `const ref = useMagnetic(0.3)` para botones magnéticos.
- Abrir buscador global: `window.dispatchEvent(new CustomEvent('cv:search-open', { detail: { q } }))`.
- Abrir CineVerso AI flotante con una pregunta: `window.dispatchEvent(new CustomEvent('cv:ai-open', { detail: { q } }))`.

## Sistema de diseño (src/styles/tokens.css + base.css + components.css)
Variables: `--bg #07070c, --bg-2, --bg-3, --surface (#ffffff0b), --surface-2, --line, --line-2, --text #f4f1ea, --text-2, --text-3, --accent #ffb547 (ámbar), --accent-2 #ff3d5a, --accent-3 #7c5cff, --font-body Manrope, --font-display 'Bebas Neue', --radius 18px, --radius-sm, --radius-card 16px, --radius-pill, --shadow-1/2/hover, --ease-out, --ease-spring, --dur-1/2/3, --header-h, --container (1400px), --gutter`.
Clases utilitarias: `.container`, `.btn` (+ `.btn-primary`, `.btn-ghost`, `.btn-glass`, `.btn-sm`, `.btn-icon`), `.chip` (+ `.is-active`), `.glass`, `.eyebrow`, `.display` (Bebas), `.muted`, `.grid-auto`, `.badge`, `.input`, `.select`, `.sr-only`, `.reveal`.
Cada página escribe su CSS en `src/styles/pages/<pagina>.css` e importa ese archivo desde la página. Prefija clases con el nombre de la página (p.ej. `.detail-hero`) para evitar colisiones.
Movimiento: respeta `prefers-reduced-motion` (desactiva animaciones no esenciales). Táctil: usa `@media (hover: hover) and (pointer: fine)` para efectos hover y ofrece equivalentes por toque.
Responsive: móvil < 640px (hay barra inferior fija de 64px: deja `padding-bottom` suficiente), tablet 640–1024, escritorio > 1024. Header fijo de altura `var(--header-h)` (64px móvil / 72px escritorio): las páginas con hero a sangre deben compensarlo.
Imágenes TMDB: usa `loading="lazy"` y `decoding="async"` salvo en el hero. Nunca inventes imágenes ni datos: si falta algo, muestra estado vacío honesto.
