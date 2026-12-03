// IA local: Ollama (API /api/tags y /api/chat con NDJSON) y, opcionalmente, LM Studio (API compatible con OpenAI).
// Nunca se finge que el modelo está disponible: todo se basa en sondeos reales.
import os from 'node:os';
import { config } from '../config.js';

const PREFERRED_FAMILIES = [/^qwen2\.5/i, /^qwen3/i, /^llama3\.[0-9]/i, /^llama3/i, /^mistral/i, /^gemma/i];

export function recommendedModelFor(totalBytes = os.totalmem()) {
  const gb = totalBytes / 1024 ** 3;
  if (gb < 8) return 'llama3.2:1b';
  if (gb < 16) return 'llama3.2:3b';
  if (gb < 32) return 'qwen2.5:7b';
  return 'qwen2.5:14b';
}

async function probe(url, { timeoutMs = 1500, headers = {} } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers });
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; } finally { clearTimeout(t); }
}

let statusCache = null; // { at, value }

export function pickModel(models, preferred = config.ollamaModel) {
  if (!models.length) return null;
  const names = models.map((m) => m.name);
  if (preferred) {
    const exact = names.find((n) => n === preferred || n === `${preferred}:latest` || n.split(':')[0] === preferred);
    if (exact) return exact;
  }
  for (const re of PREFERRED_FAMILIES) {
    const hit = names.find((n) => re.test(n) && !/embed/i.test(n));
    if (hit) return hit;
  }
  return names.find((n) => !/embed/i.test(n)) || null;
}

export async function getStatus({ force = false } = {}) {
  if (!force && statusCache && Date.now() - statusCache.at < 15000) return statusCache.value;
  const tags = await probe(`${config.ollamaUrl}/api/tags`);
  const models = (tags?.models || []).map((m) => ({
    name: m.name || m.model, size: m.size ?? null,
    parameterSize: m.details?.parameter_size || null, family: m.details?.family || null,
  }));
  const recommendedModel = recommendedModelFor();
  let lmstudio = { configured: Boolean(config.lmStudioUrl), available: false, models: [] };
  if (config.lmStudioUrl) {
    const lm = await probe(`${config.lmStudioUrl}/models`);
    lmstudio = { configured: true, available: Boolean(lm?.data), models: (lm?.data || []).map((m) => m.id) };
  }
  const value = {
    available: Boolean(tags) && models.length > 0,
    reachable: Boolean(tags),
    url: config.ollamaUrl,
    models,
    selectedModel: pickModel(models),
    recommendedModel,
    hardware: {
      totalMemGB: Math.round((os.totalmem() / 1024 ** 3) * 10) / 10,
      freeMemGB: Math.round((os.freemem() / 1024 ** 3) * 10) / 10,
      cpus: os.cpus()?.length || 0,
    },
    install: {
      linux: 'curl -fsSL https://ollama.com/install.sh | sh',
      mac: 'brew install ollama  (o descarga desde https://ollama.com/download)',
      windows: 'https://ollama.com/download/windows',
      pull: `ollama pull ${recommendedModel}`,
    },
    lmstudio,
    reason: !tags ? `Ollama no responde en ${config.ollamaUrl}.` : (!models.length ? 'Ollama está en marcha pero no tiene ningún modelo descargado.' : null),
  };
  statusCache = { at: Date.now(), value };
  return value;
}

/** Devuelve el backend de chat a usar: { kind: 'ollama'|'lmstudio', model } o null si no hay IA local disponible. */
export async function resolveBackend(requestedModel) {
  const st = await getStatus();
  if (st.available) {
    const model = requestedModel && st.models.some((m) => m.name === requestedModel) ? requestedModel : st.selectedModel;
    if (model) return { kind: 'ollama', model };
  }
  if (st.lmstudio.available && st.lmstudio.models.length) {
    const model = requestedModel && st.lmstudio.models.includes(requestedModel) ? requestedModel : st.lmstudio.models[0];
    return { kind: 'lmstudio', model };
  }
  return null;
}

async function* readLines(body) {
  const decoder = new TextDecoder();
  let buf = '';
  for await (const chunk of body) {
    buf += decoder.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (line) yield line;
    }
  }
  if (buf.trim()) yield buf.trim();
}

/** Chat en streaming. onToken(text) se llama por cada fragmento. Devuelve el texto completo. */
export async function chatStream({ model, messages, onToken, signal, format, backend } = {}) {
  const be = backend || (await resolveBackend(model));
  if (!be) throw Object.assign(new Error('No hay ningún modelo de IA local disponible (Ollama / LM Studio).'), { code: 'LLM_UNAVAILABLE' });
  let full = '';
  if (be.kind === 'ollama') {
    const res = await fetch(`${config.ollamaUrl}/api/chat`, {
      method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: be.model, messages, stream: true, ...(format ? { format } : {}), options: { temperature: 0.3 } }),
    });
    if (!res.ok || !res.body) throw new Error(`Ollama respondió HTTP ${res.status}: ${await res.text().catch(() => '')}`.slice(0, 300));
    for await (const line of readLines(res.body)) {
      let obj;
      try { obj = JSON.parse(line); } catch { continue; }
      if (obj.error) throw new Error(`Ollama: ${obj.error}`);
      const text = obj.message?.content || '';
      if (text) { full += text; onToken?.(text); }
      if (obj.done) break;
    }
    return { text: full, model: be.model, backend: 'ollama' };
  }
  // LM Studio (OpenAI-compatible, SSE)
  const res = await fetch(`${config.lmStudioUrl}/chat/completions`, {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: be.model, messages, stream: true, temperature: 0.3 }),
  });
  if (!res.ok || !res.body) throw new Error(`LM Studio respondió HTTP ${res.status}`);
  for await (const line of readLines(res.body)) {
    if (!line.startsWith('data:')) continue;
    const data = line.slice(5).trim();
    if (data === '[DONE]') break;
    try {
      const text = JSON.parse(data).choices?.[0]?.delta?.content || '';
      if (text) { full += text; onToken?.(text); }
    } catch { /* línea parcial */ }
  }
  return { text: full, model: be.model, backend: 'lmstudio' };
}

/** Chat no-streaming con salida JSON (temperatura 0). Devuelve el objeto parseado o null. */
export async function chatJson({ model, messages, signal, timeoutMs = 20000 } = {}) {
  const be = await resolveBackend(model);
  if (!be) return null;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  signal?.addEventListener?.('abort', () => ctrl.abort());
  try {
    let text = '';
    if (be.kind === 'ollama') {
      const res = await fetch(`${config.ollamaUrl}/api/chat`, {
        method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: be.model, messages, stream: false, format: 'json', options: { temperature: 0 } }),
      });
      if (!res.ok) return null;
      text = (await res.json())?.message?.content || '';
    } else {
      const res = await fetch(`${config.lmStudioUrl}/chat/completions`, {
        method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: be.model, messages, stream: false, temperature: 0 }),
      });
      if (!res.ok) return null;
      text = (await res.json())?.choices?.[0]?.message?.content || '';
    }
    const m = text.match(/\{[\s\S]*\}/);
    return m ? JSON.parse(m[0]) : null;
  } catch { return null; } finally { clearTimeout(t); }
}
