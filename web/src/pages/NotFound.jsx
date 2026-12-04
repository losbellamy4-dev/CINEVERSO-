import React from 'react';
import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="container nf">
      <style>{`
        .nf { min-height: 70vh; display: grid; place-content: center; justify-items: center; text-align: center; gap: 14px; padding: 40px 0; }
        .nf-code { font-family: var(--font-display); font-size: clamp(7rem, 26vw, 16rem); line-height: .85; margin: 0;
          background: var(--grad-brand); -webkit-background-clip: text; background-clip: text; color: transparent; position: relative; animation: nfFlicker 4s infinite; }
        .nf-code::after { content: ''; position: absolute; inset: 0; background: repeating-linear-gradient(0deg, #0000 0 3px, #07070c55 3px 4px); mix-blend-mode: multiply; }
        @keyframes nfFlicker { 0%, 92%, 100% { opacity: 1; } 93% { opacity: .4; } 95% { opacity: .9; } 96% { opacity: .2; } }
        .nf-clap { font-size: 3rem; display: inline-block; animation: nfClap 1.8s var(--ease-spring) infinite; transform-origin: 20% 80%; }
        @keyframes nfClap { 0%, 70%, 100% { transform: rotate(0); } 80% { transform: rotate(-18deg); } 88% { transform: rotate(4deg); } }
      `}</style>
      <span className="nf-clap" aria-hidden="true">🎬</span>
      <p className="nf-code">404</p>
      <h1 className="display" style={{ fontSize: 'clamp(2rem,5vw,3.4rem)', margin: 0 }}>Escena no encontrada</h1>
      <p className="muted" style={{ maxWidth: '46ch' }}>Esta página se quedó en la sala de montaje. Vuelve al inicio o busca lo que te apetece ver.</p>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
        <Link to="/" className="btn btn-primary">Volver al inicio</Link>
        <button className="btn btn-ghost" onClick={() => window.dispatchEvent(new CustomEvent('cv:search-open'))}>Buscar</button>
      </div>
    </div>
  );
}
