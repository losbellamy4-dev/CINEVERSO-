// Tarea programada: sincroniza los cines de España (OpenStreetMap + Wikidata) cada 7 días.
import { registerJob } from './registry.js';
import { syncCinemas } from '../services/cinemas.js';

registerJob({
  name: 'cinemas',
  every: 7 * 24 * 60 * 60 * 1000,
  initialDelay: 60 * 1000,
  description: 'Cines de España desde OpenStreetMap (Overpass) y Wikidata',
  run: () => syncCinemas(),
});
