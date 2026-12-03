import React, { useEffect, useRef } from 'react';

// Cursor personalizado (solo puntero fino y sin movimiento reducido): punto + anillo con inercia que
// crece sobre elementos interactivos y muestra "Ver" sobre carteles.
export default function CursorFX() {
  const dot = useRef(null), ring = useRef(null);
  useEffect(() => {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    document.documentElement.classList.add('has-cursor');
    let x = innerWidth / 2, y = innerHeight / 2, rx = x, ry = y, raf;
    const move = (e) => {
      x = e.clientX; y = e.clientY;
      if (dot.current) dot.current.style.transform = `translate(${x}px, ${y}px)`;
      const t = e.target;
      const card = t.closest?.('.movie-card');
      const inter = t.closest?.('a, button, [role="link"], input, select, textarea, label, .leaflet-marker-icon');
      ring.current?.classList.toggle('is-card', !!card);
      ring.current?.classList.toggle('is-hover', !!inter && !card);
      ring.current?.classList.toggle('is-text', !!t.closest?.('input, textarea'));
    };
    const loop = () => {
      rx += (x - rx) * 0.18; ry += (y - ry) * 0.18;
      if (ring.current) ring.current.style.transform = `translate(${rx}px, ${ry}px)`;
      raf = requestAnimationFrame(loop);
    };
    const down = () => ring.current?.classList.add('is-down');
    const up = () => ring.current?.classList.remove('is-down');
    const leave = () => { dot.current?.classList.add('is-hidden'); ring.current?.classList.add('is-hidden'); };
    const enter = () => { dot.current?.classList.remove('is-hidden'); ring.current?.classList.remove('is-hidden'); };
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerdown', down); window.addEventListener('pointerup', up);
    document.addEventListener('pointerleave', leave); document.addEventListener('pointerenter', enter);
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf); document.documentElement.classList.remove('has-cursor');
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerdown', down); window.removeEventListener('pointerup', up);
      document.removeEventListener('pointerleave', leave); document.removeEventListener('pointerenter', enter);
    };
  }, []);
  return (
    <>
      <div ref={dot} className="cursor-dot" aria-hidden="true" />
      <div ref={ring} className="cursor-ring" aria-hidden="true"><span>Ver</span></div>
    </>
  );
}
