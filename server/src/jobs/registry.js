// Planificador interno: registro de tareas, ejecución con registro en sync_log, sin solapamientos.
import { logStart, logEnd, lastRun } from '../db.js';

const jobs = new Map(); // name -> { name, every (ms), description, run, running, timer, nextRun, initialDelay }

/** registerJob({ name, every: ms, description, run: async () => ({ items, details }) , initialDelay?: ms }) */
export function registerJob(job) {
  jobs.set(job.name, { initialDelay: 5000, ...job, running: false, timer: null, nextRun: null });
}

export async function runJob(name) {
  const job = jobs.get(name);
  if (!job) throw new Error(`Tarea desconocida: ${name}`);
  if (job.running) return { skipped: true, reason: 'ya en ejecución' };
  job.running = true;
  const id = logStart(name);
  try {
    const res = (await job.run()) || {};
    logEnd(id, { status: 'ok', items: res.items || 0, details: res.details || null });
    return { ok: true, ...res };
  } catch (err) {
    console.error(`[job:${name}]`, err.message);
    logEnd(id, { status: 'error', error: String(err.message || err).slice(0, 500) });
    return { ok: false, error: err.message };
  } finally {
    job.running = false;
  }
}

export function listJobs() {
  return [...jobs.values()].map((j) => {
    const lr = lastRun(j.name);
    return { name: j.name, description: j.description || '', every: j.every, everyMinutes: Math.round(j.every / 60000),
      running: j.running, nextRun: j.nextRun, lastRun: lr?.finished_at || lr?.started_at || null,
      lastStatus: lr?.status || null, lastError: lr?.error || null, items: lr?.items ?? null };
  });
}

export function startScheduler() {
  for (const job of jobs.values()) {
    const lr = lastRun(job.name);
    const since = lr?.finished_at ? Date.now() - Date.parse(lr.finished_at) : Infinity;
    // Si la última ejecución es reciente, espera al siguiente ciclo; si no, arranca tras initialDelay.
    const first = since < job.every ? job.every - since : job.initialDelay;
    const schedule = (delay) => {
      job.nextRun = new Date(Date.now() + delay).toISOString();
      job.timer = setTimeout(async () => { await runJob(job.name); schedule(job.every); }, delay);
      job.timer.unref?.();
    };
    schedule(first);
  }
  console.log(`[scheduler] ${jobs.size} tareas programadas: ${[...jobs.keys()].join(', ')}`);
}

export function stopScheduler() { for (const j of jobs.values()) clearTimeout(j.timer); }
