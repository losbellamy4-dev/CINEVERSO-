// CLI: ejecuta una tarea de sincronización (o todas) y termina.  Uso: npm run sync -- [nombre|all]
import '../services/catalog.js';
import { runJob, listJobs } from './registry.js';

try { await import('./cinemas-job.js'); } catch (err) { if (err.code !== 'ERR_MODULE_NOT_FOUND') console.warn('[run-once] cinemas-job:', err.message); }

const arg = process.argv[2] || 'all';
const names = arg === 'all' ? listJobs().map((j) => j.name) : arg.split(',');
const known = new Set(listJobs().map((j) => j.name));
let failed = 0;
for (const name of names) {
  if (!known.has(name)) { console.error(`Tarea desconocida: ${name}. Disponibles: ${[...known].join(', ')}`); failed++; continue; }
  const t0 = Date.now();
  console.log(`▶ ${name}…`);
  const r = await runJob(name);
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  if (r.ok) console.log(`✔ ${name}: ${r.items || 0} elementos (${secs}s)${r.details ? ' ' + JSON.stringify(r.details) : ''}`);
  else if (r.skipped) console.log(`… ${name}: omitida (${r.reason})`);
  else { failed++; console.error(`✖ ${name}: ${r.error} (${secs}s)`); }
}
process.exit(failed ? 1 : 0);
