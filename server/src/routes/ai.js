// /api/ai — estado de la IA local, análisis de intención y chat en streaming (SSE).
import express, { Router } from 'express';
import { getStatus } from '../services/ollama.js';
import { parseIntentSmart, runChat } from '../services/assistant.js';

const router = Router();
router.use(express.json({ limit: '200kb' }));

router.get('/status', async (req, res) => {
  res.json(await getStatus({ force: req.query.refresh === '1' }));
});

router.post('/parse', async (req, res) => {
  const q = String(req.body?.q || '').trim();
  if (!q) return res.status(400).json({ error: 'Falta el texto a analizar (q).' });
  res.json(await parseIntentSmart(q, req.body?.context || {}, { model: req.body?.model }));
});

router.post('/chat', async (req, res) => {
  const { messages, model, context } = req.body || {};
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive', 'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();
  const ctrl = new AbortController();
  const send = (event, data) => {
    if (res.writableEnded || ctrl.signal.aborted) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    res.flush?.(); // si hay middleware de compresión
  };
  const hb = setInterval(() => { if (!res.writableEnded) { res.write(': ping\n\n'); res.flush?.(); } }, 15000);
  res.on('close', () => { if (!res.writableFinished) ctrl.abort(); clearInterval(hb); });
  try {
    await runChat({ messages, model, context: context || {}, send, signal: ctrl.signal });
  } catch (err) {
    send('error', { message: `Error del asistente: ${err.message}` });
    send('done', { llm: false, model: null, error: true });
  } finally {
    clearInterval(hb);
    if (!res.writableEnded) res.end();
  }
});

export default router;
