// CategoryFX — capa de fondo animada y temática por categoría (theme.effect).
// Efectos ligeros: CSS (transform/opacity) y, para partículas, un único <canvas> con
// requestAnimationFrame limitado (~40 fps), en pausa con la pestaña oculta, fuera de pantalla
// o con prefers-reduced-motion (en ese caso se pinta un único fotograma estático).
import React, { useEffect, useRef } from 'react';
import '../styles/category-fx.css';

/* ── Tipografías de categoría (Google Fonts, una sola vez por familia) ─────────── */
const loadedFonts = new Set(['Bebas Neue', 'Manrope']); // ya cargadas en index.html
const GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|georgia|courier new|arial|helvetica)$/i;
const AXES = {
  Fredoka: ':wght@400;600;700',
  Orbitron: ':wght@500;700;900',
  Cinzel: ':wght@500;700;900',
  'Playfair Display': ':ital,wght@0,500;0,700;0,900;1,500',
  Oswald: ':wght@400;600;700',
};

/** Nombre de la primera familia de theme.font, p. ej. "'Creepster', 'Bebas Neue', cursive" → "Creepster". */
export function fontFamilyName(theme) {
  const first = String(theme?.font || '').split(',')[0] || '';
  return first.replace(/["']/g, '').trim();
}

function injectFamily(family) {
  if (!family || GENERIC.test(family) || loadedFonts.has(family) || typeof document === 'undefined') return;
  loadedFonts.add(family);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}${AXES[family] || ''}&display=swap`;
  link.dataset.cvFont = family;
  document.head.appendChild(link);
}

/** Inyecta (una vez) el <link> de Google Fonts de la tipografía de la categoría. */
export function loadCategoryFont(theme) { injectFamily(fontFamilyName(theme)); }
/** Igual que loadCategoryFont para varias categorías. */
export function loadCategoryFonts(themes = []) { themes.forEach((t) => injectFamily(fontFamilyName(t))); }

/** Variables CSS del tema para aplicar en un contenedor (sobrescribe el acento global). */
export function themeVars(theme = {}) {
  return {
    '--accent': theme.accent,
    '--accent-2': theme.accent2,
    '--accent-3': theme.accent3,
    '--cat-bg': theme.bg,
    '--cat-font': theme.font,
  };
}

/* ── Partículas (canvas) ─────────────────────────────────────────────────────── */
const R = (a, b) => a + Math.random() * (b - a);
const P = (arr) => arr[(Math.random() * arr.length) | 0];
const TAU = Math.PI * 2;

const PRESETS = {
  sparkles: {
    density: 9000, max: 90, blend: 'lighter',
    spawn: (w, h, c, init) => ({ x: R(0, w), y: init ? R(0, h) : h + 10, r: R(0.6, 2.2), vx: R(-0.15, 0.15), vy: -R(0.1, 0.45), t: R(0, TAU), ts: R(0.03, 0.08), c: P(c) }),
    step: (p, dt) => { p.x += p.vx * dt; p.y += p.vy * dt; p.t += p.ts * dt; if (p.y < -12) p.dead = true; },
    render: (ctx, p) => {
      const s = p.r * 3.2;
      ctx.globalAlpha = 0.25 + 0.75 * Math.abs(Math.sin(p.t));
      ctx.fillStyle = p.c;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - s);
      ctx.quadraticCurveTo(p.x, p.y, p.x + s, p.y);
      ctx.quadraticCurveTo(p.x, p.y, p.x, p.y + s);
      ctx.quadraticCurveTo(p.x, p.y, p.x - s, p.y);
      ctx.quadraticCurveTo(p.x, p.y, p.x, p.y - s);
      ctx.fill();
    },
  },
  embers: {
    density: 12000, max: 80, blend: 'lighter',
    spawn: (w, h, c, init) => ({ x: R(0, w), y: init ? R(0, h) : h + R(0, 40), r: R(0.8, 2.6), vx: R(-0.3, 0.3), vy: -R(0.6, 1.8), life: init ? R(0, 1) : 0, ls: R(0.003, 0.008), wob: R(0, TAU), c: P(c) }),
    step: (p, dt) => { p.wob += 0.05 * dt; p.x += (p.vx + Math.sin(p.wob) * 0.4) * dt; p.y += p.vy * dt; p.life += p.ls * dt; if (p.life >= 1 || p.y < -20) p.dead = true; },
    render: (ctx, p) => {
      const a = Math.sin(p.life * Math.PI);
      ctx.fillStyle = p.c;
      ctx.globalAlpha = a * 0.18; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 3.2, 0, TAU); ctx.fill();
      ctx.globalAlpha = a; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
    },
  },
  stars: {
    density: 4500, max: 170,
    spawn: (w, h, c, init) => ({ x: init ? R(0, w) : w + 2, y: R(0, h), r: R(0.3, 1.5), vx: -R(0.02, 0.12), t: R(0, TAU), ts: R(0.01, 0.05), c: Math.random() < 0.7 ? '#ffffff' : P(c) }),
    step: (p, dt, w, h) => {
      p.x += p.vx * dt; p.t += p.ts * dt;
      if (p.x < -3) p.dead = true;
      if (!p.shoot && Math.random() < 0.00012 * dt) p.shoot = { x: p.x, y: p.y, life: 0 };
      if (p.shoot) { p.shoot.life += 0.025 * dt; p.shoot.x += 9 * dt; p.shoot.y += 3.5 * dt; if (p.shoot.life >= 1 || p.shoot.x > w || p.shoot.y > h) p.shoot = null; }
    },
    render: (ctx, p) => {
      ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(p.t));
      ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
      if (p.shoot) {
        const s = p.shoot;
        ctx.globalAlpha = Math.sin(s.life * Math.PI) * 0.9;
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - 70, s.y - 27); ctx.stroke();
      }
    },
  },
  confetti: {
    density: 14000, max: 70,
    spawn: (w, h, c, init) => ({ x: R(0, w), y: init ? R(-h, h) : R(-40, -10), w: R(4, 9), h: R(6, 14), vx: R(-0.5, 0.5), vy: R(0.8, 2), rot: R(0, TAU), vr: R(-0.08, 0.08), flip: R(0, TAU), c: P(c) }),
    step: (p, dt, w, h) => { p.y += p.vy * dt; p.x += (p.vx + Math.sin(p.flip) * 0.5) * dt; p.rot += p.vr * dt; p.flip += 0.06 * dt; if (p.y > h + 20) p.dead = true; },
    render: (ctx, p) => {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(1, Math.cos(p.flip));
      ctx.globalAlpha = 0.85; ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    },
  },
  bubbles: {
    density: 20000, max: 45,
    spawn: (w, h, c, init) => ({ x: R(0, w), y: init ? R(0, h) : h + R(10, 60), r: R(4, 22), vy: -R(0.3, 1), wob: R(0, TAU), c: P(c) }),
    step: (p, dt) => { p.wob += 0.03 * dt; p.x += Math.sin(p.wob) * 0.35 * dt; p.y += p.vy * dt; if (p.y < -p.r - 10) p.dead = true; },
    render: (ctx, p) => {
      ctx.globalAlpha = 0.08; ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
      ctx.globalAlpha = 0.5; ctx.strokeStyle = p.c; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.globalAlpha = 0.4; ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(p.x - p.r * 0.35, p.y - p.r * 0.35, p.r * 0.22, 0, TAU); ctx.fill();
    },
  },
  petals: {
    density: 16000, max: 50,
    spawn: (w, h, c, init) => ({ x: R(-50, w), y: init ? R(0, h) : -20, s: R(5, 10), vx: R(0.2, 0.8), vy: R(0.5, 1.3), rot: R(0, TAU), vr: R(-0.04, 0.04), sway: R(0, TAU), c: P(c) }),
    step: (p, dt, w, h) => { p.sway += 0.03 * dt; p.x += (p.vx + Math.sin(p.sway) * 0.6) * dt; p.y += p.vy * dt; p.rot += p.vr * dt; if (p.y > h + 20 || p.x > w + 40) p.dead = true; },
    render: (ctx, p) => {
      const s = p.s;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.globalAlpha = 0.8; ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.moveTo(0, -s);
      ctx.bezierCurveTo(s * 0.9, -s * 0.5, s * 0.6, s * 0.8, 0, s);
      ctx.bezierCurveTo(-s * 0.6, s * 0.8, -s * 0.9, -s * 0.5, 0, -s);
      ctx.fill(); ctx.restore();
    },
  },
  rain: {
    density: 5000, max: 160,
    spawn: (w, h, c, init) => ({ x: R(-100, w), y: init ? R(0, h) : R(-h * 0.3, -10), len: R(10, 24), v: R(7, 13), a: R(0.12, 0.4), c: c[2] || '#cfd8ff' }),
    step: (p, dt, w, h) => { p.x += p.v * 0.18 * dt; p.y += p.v * dt; if (p.y > h + p.len) p.dead = true; },
    render: (ctx, p) => {
      ctx.globalAlpha = p.a; ctx.strokeStyle = p.c; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.len * 0.18, p.y - p.len); ctx.stroke();
    },
  },
  dust: {
    density: 9000, max: 90,
    spawn: (w, h, c, init) => ({ x: init ? R(0, w) : -5, y: R(0, h), r: R(0.5, 2), vx: R(0.15, 0.6), vy: R(-0.1, 0.1), t: R(0, TAU), c: P(c) }),
    step: (p, dt, w) => { p.x += p.vx * dt; p.y += (p.vy + Math.sin(p.t) * 0.1) * dt; p.t += 0.02 * dt; if (p.x > w + 5) p.dead = true; },
    render: (ctx, p) => { ctx.globalAlpha = 0.22 + 0.22 * Math.sin(p.t); ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill(); },
  },
  ash: {
    density: 10000, max: 80,
    spawn: (w, h, c, init) => ({ x: R(0, w), y: init ? R(0, h) : -10, r: R(0.8, 2.6), vx: R(-0.2, 0.3), vy: R(0.2, 0.7), t: R(0, TAU), glow: Math.random() < 0.12, c: c[1] }),
    step: (p, dt, w, h) => { p.t += 0.02 * dt; p.x += (p.vx + Math.sin(p.t) * 0.3) * dt; p.y += p.vy * dt; if (p.y > h + 10) p.dead = true; },
    render: (ctx, p) => {
      ctx.globalAlpha = p.glow ? 0.85 : 0.5; ctx.fillStyle = p.glow ? p.c : '#9b9890';
      ctx.beginPath(); ctx.ellipse(p.x, p.y, p.r, p.r * 0.6, p.t, 0, TAU); ctx.fill();
    },
  },
  quake: {
    density: 12000, max: 60,
    spawn: (w, h, c, init) => ({ x: R(0, w), y: init ? R(0, h) : -10, r: R(0.6, 2.4), vx: R(-0.3, 0.3), vy: R(1, 3), c: P(['#8a7f74', '#5a5048', c[1]]) }),
    step: (p, dt, w, h) => { p.vy += 0.02 * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.y > h + 10) p.dead = true; },
    render: (ctx, p) => { ctx.globalAlpha = 0.55; ctx.fillStyle = p.c; ctx.fillRect(p.x, p.y, p.r * 1.6, p.r); },
  },
};

function ParticleCanvas({ effect, colors, intensity = 1 }) {
  const ref = useRef(null);
  const key = colors.join(',');
  useEffect(() => {
    const canvas = ref.current;
    const cfg = PRESETS[effect];
    const ctx = canvas?.getContext?.('2d');
    if (!canvas || !cfg || !ctx) return undefined;
    const palette = key.split(',');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let w = 1, h = 1, raf = 0, last = 0, running = false, visible = true, parts = [];

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = Math.max(1, r.width); h = Math.max(1, r.height);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.max(8, Math.round(Math.min(cfg.max, (w * h) / cfg.density) * intensity));
      parts = Array.from({ length: count }, () => cfg.spawn(w, h, palette, true));
    };
    const draw = (dt) => {
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = cfg.blend || 'source-over';
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (dt) cfg.step(p, dt, w, h);
        if (p.dead) { parts[i] = cfg.spawn(w, h, palette, false); continue; }
        cfg.render(ctx, p);
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    };
    const loop = (t) => {
      raf = requestAnimationFrame(loop);
      const elapsed = t - last;
      if (elapsed < 25) return; // ~40 fps máx.
      last = t;
      draw(Math.min(elapsed, 64) / 16.67);
    };
    const start = () => { if (running) return; running = true; last = performance.now(); raf = requestAnimationFrame(loop); };
    const stop = () => { running = false; cancelAnimationFrame(raf); };
    const sync = () => { if (reduce.matches || document.hidden || !visible) stop(); else start(); };

    resize(); draw(0);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { resize(); if (!running) draw(0); }) : null;
    ro?.observe(canvas);
    const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); }) : null;
    io?.observe(canvas);
    document.addEventListener('visibilitychange', sync);
    reduce.addEventListener?.('change', sync);
    sync();
    return () => {
      stop(); ro?.disconnect(); io?.disconnect();
      document.removeEventListener('visibilitychange', sync);
      reduce.removeEventListener?.('change', sync);
    };
  }, [effect, key, intensity]);
  return <canvas ref={ref} className="cfx-canvas" />;
}

/* ── Capas CSS por efecto ───────────────────────────────────────────────────── */
const EQ_BARS = Array.from({ length: 28 }, (_, i) => ({ d: `${0.55 + ((i * 37) % 10) / 12}s`, dl: `${-((i * 53) % 17) / 10}s` }));

function Layers({ effect }) {
  switch (effect) {
    case 'fog': return (<><div className="cfx-fog l1" /><div className="cfx-fog l2" /><div className="cfx-fog l3" /><div className="cfx-vignette" /></>);
    case 'neon-grid': return (<><div className="cfx-sun" /><div className="cfx-horizon" /><div className="cfx-grid-wrap"><div className="cfx-grid" /></div></>);
    case 'scanlines': return (<><div className="cfx-scan" /><div className="cfx-scanbar" /><div className="cfx-vignette" /></>);
    case 'grain': return (<><div className="cfx-grain" /><div className="cfx-scratch" /><div className="cfx-vignette" /></>);
    case 'hud': return (
      <>
        <div className="cfx-hudgrid" />
        <svg className="cfx-hud" viewBox="0 0 400 400" fill="none" stroke="currentColor">
          <circle className="r1" cx="200" cy="200" r="190" strokeWidth="1" strokeDasharray="3 9" />
          <circle className="r2" cx="200" cy="200" r="150" strokeWidth="2" strokeDasharray="140 30 18 30" />
          <circle className="r3" cx="200" cy="200" r="108" strokeWidth="1" strokeDasharray="60 14" />
          <circle cx="200" cy="200" r="64" strokeWidth="1" opacity=".6" />
          <path d="M200 0v44M200 356v44M0 200h44M356 200h44M200 170v60M170 200h60" strokeWidth="1" opacity=".8" />
        </svg>
        <div className="cfx-radar" />
        <div className="cfx-scanbar" />
      </>
    );
    case 'halftone': return (<><div className="cfx-burst" /><div className="cfx-halftone" /></>);
    case 'speedlines': return (<><div className="cfx-speed" /><div className="cfx-vignette" /></>);
    case 'smoke': return (<><div className="cfx-smoke s1" /><div className="cfx-smoke s2" /><div className="cfx-smoke s3" /><div className="cfx-smoke s4" /><div className="cfx-vignette" /></>);
    case 'sirens': return (<><div className="cfx-siren red" /><div className="cfx-siren blue" /><div className="cfx-scan" /></>);
    case 'blinds': return (<><div className="cfx-lamp" /><div className="cfx-blinds" /><div className="cfx-smoke s1" /><div className="cfx-grain" /><div className="cfx-vignette" /></>);
    case 'glitch': return (<><div className="cfx-glitch g1" /><div className="cfx-glitch g2" /><div className="cfx-glitch g3" /><div className="cfx-scan" /></>);
    case 'equalizer': return (<><div className="cfx-soft" /><div className="cfx-eq">{EQ_BARS.map((b, i) => <span key={i} style={{ '--d': b.d, '--dl': b.dl }} />)}</div></>);
    case 'filmstrip': return (<><div className="cfx-soft" /><div className="cfx-strip left" /><div className="cfx-strip right" /></>);
    case 'quake': return (<><div className="cfx-haze hot" /><div className="cfx-crack" /></>);
    case 'rain': return (<><div className="cfx-rain-tint" /></>);
    case 'dust': return (<><div className="cfx-haze" /></>);
    case 'ash': return (<><div className="cfx-haze ash" /></>);
    case 'embers': return (<><div className="cfx-haze hot" /></>);
    case 'stars': return (<><div className="cfx-nebula" /></>);
    case 'sparkles': return (<><div className="cfx-aurora" /></>);
    default: return (<><div className="cfx-soft" /></>);
  }
}

/**
 * <CategoryFX effect="fog" theme={category.theme} fixed? intensity? className? />
 * Capa decorativa (aria-hidden) que ocupa su contenedor (position:absolute) o la ventana (fixed).
 */
export default function CategoryFX({ effect = 'grain', theme = {}, fixed = false, intensity = 1, className = '' }) {
  const colors = [theme.accent || '#ffb547', theme.accent2 || '#ff3d5a', theme.accent3 || '#7c5cff'];
  const style = { '--fx-a': colors[0], '--fx-b': colors[1], '--fx-c': colors[2], '--fx-bg': theme.bg || '#07070c' };
  return (
    <div className={`cfx cfx--${effect}${fixed ? ' cfx--fixed' : ''} ${className}`} style={style} aria-hidden="true">
      <Layers effect={effect} />
      {PRESETS[effect] && <ParticleCanvas effect={effect} colors={colors} intensity={intensity} />}
    </div>
  );
}
