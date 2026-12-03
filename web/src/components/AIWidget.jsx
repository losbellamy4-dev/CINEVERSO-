import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import AIChat from './AIChat.jsx';
import '../styles/ai.css';

/** Lanzador flotante de CineVerso AI (oculto en /ai, donde está la página completa). */
export default function AIWidget() {
  const { pathname } = useLocation();
  const hidden = pathname === '/ai' || pathname.startsWith('/ai/');
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false); // el chat se monta al abrir por primera vez y sigue vivo al cerrar
  const [ask, setAsk] = useState(null);
  const launcherRef = useRef(null);
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;

  const close = useCallback(() => {
    setOpen(false);
    setTimeout(() => launcherRef.current?.focus({ preventScroll: true }), 50);
  }, []);

  useEffect(() => {
    const onOpen = (e) => {
      if (hiddenRef.current) return; // en /ai lo gestiona la propia página
      const q = e.detail?.q;
      setMounted(true);
      setOpen(true);
      if (q && String(q).trim()) setAsk({ q: String(q).trim(), nonce: Date.now() + Math.random() });
    };
    window.addEventListener('cv:ai-open', onOpen);
    return () => window.removeEventListener('cv:ai-open', onOpen);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);

  // En móvil (pantalla completa) se minimiza tras navegar para que se vea la página abierta.
  const onNavigate = useCallback(() => {
    if (window.matchMedia('(max-width: 640px)').matches) setTimeout(() => setOpen(false), 900);
  }, []);

  if (hidden) return null;

  const toggle = () => { setMounted(true); setOpen((v) => !v); };

  return (
    <>
      <button
        ref={launcherRef}
        type="button"
        className={`aiw-launcher ${open ? 'is-open' : ''}`}
        onClick={toggle}
        aria-expanded={open}
        aria-controls="cv-ai-panel"
        aria-label={open ? 'Cerrar CineVerso AI' : 'Abrir CineVerso AI'}
      >
        <span className="aiw-glow" aria-hidden="true" />
        <span className="aiw-orb" aria-hidden="true" />
        <span className="aiw-icon" aria-hidden="true">{open ? '×' : 'AI'}</span>
        {!open && <span className="aiw-label" aria-hidden="true">Pregunta a CineVerso AI</span>}
      </button>

      <section
        id="cv-ai-panel"
        className={`aiw-panel ${open ? 'is-open' : ''}`}
        role="dialog"
        aria-modal="false"
        aria-label="CineVerso AI"
        aria-hidden={!open}
      >
        <header className="aiw-head">
          <span className="aiw-head__orb" aria-hidden="true" />
          <div className="aiw-head__title">
            <strong>CineVerso AI</strong>
            <span>Asistente de cine local · datos reales</span>
          </div>
          <Link to="/ai" className="btn btn-sm btn-ghost" onClick={() => setOpen(false)} title="Abrir a pantalla completa">Ampliar</Link>
          <button type="button" className="btn-icon" onClick={close} aria-label="Cerrar CineVerso AI">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4Z" /></svg>
          </button>
        </header>
        <div className="aiw-body">
          {mounted && <AIChat compact ask={ask} autoFocus={open} onNavigate={onNavigate} />}
        </div>
      </section>
    </>
  );
}
