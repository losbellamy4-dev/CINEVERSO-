// Pruebas de humo: utilidades de texto, validación de comentarios y API sin TMDB configurado.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cineverso-test-'));
process.env.DB_PATH = path.join(tmp, 'test.db');
process.env.TMDB_API_KEY = '';
process.env.TMDB_READ_TOKEN = '';
process.env.SCHEDULER_ENABLED = 'false';
process.env.CRON_SECRET = 'secreto-de-prueba';
process.env.ADMIN_TOKEN = '';

const { fuzzyScore } = await import('../src/lib/text.js');
const { validateComment } = await import('../src/services/comments.js');
const { app } = await import('../src/index.js');

const server = app.listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('fuzzyScore tolera erratas', () => {
  assert.ok(fuzzyScore('Interstelar', 'Interstellar') > 0.8);
  assert.ok(fuzzyScore('Oppenhaimer', 'Oppenheimer') > 0.8);
  assert.ok(fuzzyScore('el senor de los anillos la comunidad del aniyo', 'El señor de los anillos: La comunidad del anillo') > 0.8);
  assert.ok(fuzzyScore('Interstelar', 'Titanic') < 0.5);
});

test('validación de comentarios', () => {
  assert.equal(validateComment({ author: 'Ana', text: 'Una película estupenda, la recomiendo.', rating: 9 }).ok, true);
  assert.equal(validateComment({ author: 'A', text: 'Una película estupenda, la recomiendo.' }).ok, false);
  assert.equal(validateComment({ author: 'Ana', text: 'corto' }).ok, false);
  assert.equal(validateComment({ author: 'Ana', text: 'x'.repeat(1501) }).ok, false);
  assert.equal(validateComment({ author: 'Ana', text: 'Una película estupenda.', rating: 11 }).ok, false);
  assert.equal(validateComment({ author: 'Ana', text: 'Una película estupenda.', website: 'http://spam' }).honeypot, true);
  assert.equal(validateComment({ author: 'Bot', text: 'mira http://a.com http://b.com http://c.com ya' }).ok, false);
  assert.equal(validateComment({ author: 'Bot', text: 'genialllllllllllllll de verdad' }).ok, false);
});

test('GET /api/health', async () => {
  const r = await fetch(`${base}/api/health`);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.ok, true);
  assert.ok(j.version);
});

test('discover sin TMDB → 503 TMDB_NOT_CONFIGURED', async () => {
  const r = await fetch(`${base}/api/movies/discover?genres=878`);
  assert.equal(r.status, 503);
  const j = await r.json();
  assert.equal(j.code, 'TMDB_NOT_CONFIGURED');
  assert.match(j.error, /TMDB_API_KEY/);
});

test('búsqueda sin TMDB devuelve categorías y plataformas', async () => {
  const j = await (await fetch(`${base}/api/search?q=${encodeURIComponent('netflix terror')}`)).json();
  assert.ok(j.categories.some((c) => c.slug === 'terror'));
  assert.ok(j.platforms.some((p) => p.id === 8));
  assert.deepEqual(j.movies, []);
});

test('comentarios: publicar, honeypot, denunciar', async () => {
  const post = (body) => fetch(`${base}/api/movies/27205/comments`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const ok = await post({ author: 'Lucía', text: 'Me encantó la banda sonora y el final.', rating: 8, website: '' });
  assert.equal(ok.status, 201);
  const c = await ok.json();
  assert.equal(c.status, 'visible');
  assert.equal((await post({ author: 'Bot', text: 'Comentario automático de prueba', website: 'x' })).status, 400);
  const rep = await (await fetch(`${base}/api/comments/${c.id}/report`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"reason":"spam"}' })).json();
  assert.equal(rep.ok, true);
  const reviews = await (await fetch(`${base}/api/movies/27205/reviews`)).json();
  assert.equal(reviews.community.length, 1);
  assert.equal(reviews.stats.communityCount, 1);
});

test('cron y admin protegidos', async () => {
  assert.equal((await fetch(`${base}/api/cron/trending`, { method: 'POST' })).status, 401);
  assert.equal((await fetch(`${base}/api/admin/comments`)).status, 403);
  const r = await fetch(`${base}/api/cron/trending`, { method: 'POST', headers: { Authorization: 'Bearer secreto-de-prueba' } });
  const j = await r.json();
  assert.equal(j.results.trending.ok, false); // sin TMDB la tarea queda registrada como error
  const log = await (await fetch(`${base}/api/sync/log`)).json();
  assert.equal(log[0].job, 'trending');
  assert.equal(log[0].status, 'error');
});
