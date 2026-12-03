// Utilidades de texto: normalización, Levenshtein, similitud difusa y tokenización (ES/EN).
export function normalize(s = '') {
  return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9ñ\s]/g, ' ').replace(/ñ/g, 'n').replace(/\s+/g, ' ').trim();
}

export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

// Similitud 0..1 basada en Levenshtein normalizado
export function similarity(a, b) {
  a = normalize(a); b = normalize(b);
  if (!a || !b) return 0;
  const d = levenshtein(a, b);
  return 1 - d / Math.max(a.length, b.length);
}

// Similitud de "mejor ventana": compara la consulta con subcadenas de palabras del título (y viceversa)
export function fuzzyScore(query, title) {
  const q = normalize(query), t = normalize(title);
  if (!q || !t) return 0;
  if (q === t) return 1;
  if (t.startsWith(q) || q.startsWith(t)) return 0.92 * Math.min(q.length, t.length) / Math.max(q.length, t.length) + 0.08;
  const qw = q.split(' '), tw = t.split(' ');
  let best = similarity(q, t);
  // ventanas de palabras del mismo tamaño que la consulta
  for (let size = Math.max(1, qw.length - 1); size <= Math.min(tw.length, qw.length + 1); size++) {
    for (let i = 0; i + size <= tw.length; i++) {
      const win = tw.slice(i, i + size).join(' ');
      best = Math.max(best, similarity(q, win) * (size / Math.max(size, tw.length)) ** 0.25);
    }
  }
  // cobertura de palabras (tolerante a erratas por palabra)
  let hits = 0;
  for (const w of qw) {
    if (w.length < 2) continue;
    const m = Math.max(...tw.map((x) => similarity(w, x)));
    if (m >= 0.75) hits += m;
  }
  const coverage = hits / qw.filter((w) => w.length >= 2).length || 0;
  return Math.max(best, coverage * 0.9);
}

export const STOPWORDS_ES = new Set(('el la los las un una unos unas de del al a en y o u que por para con sin sobre entre ' +
  'mi mis tu tus su sus es son ser fue era quiero quieres puedo puedes donde cuando como cual cuales quien quienes ' +
  'me te se le les lo nos pelicula peliculas film films movie ver busca busco buscar dame muestrame ensename hay ' +
  'algo alguna algun esta este estas estos esa ese the of and to in on for with').split(' '));

export function keywords(s) {
  return normalize(s).split(' ').filter((w) => w.length > 2 && !STOPWORDS_ES.has(w));
}
