// Pruebas del motor de intención (sin LLM) y de la búsqueda de cines sobre el seed real.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIntent } from '../src/services/intent.js';
import { searchCinemas, cinemaCount } from '../src/services/cinemas.js';
import { normalize } from '../src/lib/text.js';

test('dónde ver → where_to_watch', () => {
  const r = parseIntent('¿Dónde puedo ver Interstellar?');
  assert.equal(r.type, 'where_to_watch');
  assert.equal(r.params.title, 'Interstellar');
  assert.equal(r.source, 'rules');
});

test('reparto → cast', () => {
  const r = parseIntent('¿Quién protagoniza Oppenheimer?');
  assert.equal(r.type, 'cast');
  assert.equal(r.params.title, 'Oppenheimer');
});

test('filmografía de director', () => {
  const r = parseIntent('¿Qué películas ha dirigido Christopher Nolan?');
  assert.equal(r.type, 'director_filmography');
  assert.equal(normalize(r.params.person), 'christopher nolan');
});

test('terror de 2020 → discover', () => {
  const r = parseIntent('¿Qué películas de terror hay de 2020?');
  assert.equal(r.type, 'discover');
  assert.equal(r.params.category, 'terror');
  assert.equal(r.params.yearFrom, 2020);
  assert.equal(r.params.yearTo, 2020);
});

test('cines de Sevilla → cinemas_city', () => {
  const r = parseIntent('Busca cines de Sevilla');
  assert.equal(r.type, 'cinemas_city');
  assert.equal(r.params.city, 'Sevilla');
});

test('favoritos → navigate', () => {
  const r = parseIntent('Enséñame mis favoritos');
  assert.equal(r.type, 'navigate');
  assert.equal(r.params.to, '/favoritos');
});

test('ciencia ficción años 90, < 2 h, disponible en España', () => {
  const r = parseIntent('Busco una película de ciencia ficción de los años 90, que dure menos de dos horas y esté disponible en España');
  assert.equal(r.type, 'discover');
  assert.deepEqual(r.params.genres, [878]);
  assert.equal(r.params.yearFrom, 1990);
  assert.equal(r.params.yearTo, 1999);
  assert.equal(r.params.runtimeMax, 120);
  assert.equal(r.params.onlyAvailableES, true);
});

test('película en un cine de una ciudad', () => {
  const r = parseIntent('Quiero ver Interstelar en un cine de Sevilla esta tarde');
  assert.equal(r.type, 'movie_in_cinema_city');
  assert.equal(r.params.title, 'Interstelar');
  assert.equal(r.params.city, 'Sevilla');
  assert.equal(r.params.when, 'afternoon');
});

test('terror en Netflix → discover con proveedor 8', () => {
  const r = parseIntent('¿Qué películas de terror puedo ver en Netflix?');
  assert.equal(r.type, 'discover');
  assert.equal(r.params.category, 'terror');
  assert.deepEqual(r.params.providers, [8]);
});

test('«esta película» usa el contexto', () => {
  const r = parseIntent('¿Dónde puedo ver esta película?', { movieId: 157336 });
  assert.equal(r.type, 'where_to_watch');
  assert.equal(r.params.movieId, 157336);
});

test('searchCinemas({ city: "Sevilla" }) devuelve cines reales del seed', () => {
  assert.ok(cinemaCount() > 0, 'la tabla de cines debe cargarse desde el seed');
  const r = searchCinemas({ city: 'Sevilla' });
  assert.ok(r.results.length >= 1);
  for (const c of r.results) {
    assert.ok(c.name && Number.isFinite(c.lat) && Number.isFinite(c.lon));
    assert.ok(['OpenStreetMap', 'Wikidata'].includes(c.source));
    assert.match(c.sourceUrl, /^https:\/\/www\.(openstreetmap|wikidata)\.org\//);
  }
});

test('searchCinemas por coordenadas ordena por distancia', () => {
  const r = searchCinemas({ lat: 40.4168, lon: -3.7038, radius: 10, limit: 10 });
  assert.ok(r.results.length >= 1);
  for (let i = 1; i < r.results.length; i++) assert.ok(r.results[i].distanceKm >= r.results[i - 1].distanceKm);
});
