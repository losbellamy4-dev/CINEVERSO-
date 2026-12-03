import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import AIChat from '../components/AIChat.jsx';
import '../styles/ai.css';

export default function AIPage() {
  const [params] = useSearchParams();
  const [ask, setAsk] = useState(() => (params.get('q') ? { q: params.get('q'), nonce: 'url' } : null));

  useEffect(() => { document.title = 'CineVerso AI · Asistente de cine local'; }, []);

  // En /ai el widget flotante está oculto: la página atiende las peticiones «cv:ai-open».
  useEffect(() => {
    const onOpen = (e) => {
      const q = e.detail?.q;
      if (q && String(q).trim()) setAsk({ q: String(q).trim(), nonce: Date.now() + Math.random() });
      document.getElementById('aic-input')?.focus();
    };
    window.addEventListener('cv:ai-open', onOpen);
    return () => window.removeEventListener('cv:ai-open', onOpen);
  }, []);

  return (
    <div className="aipage">
      <div className="container">
        <section className="aipage-hero">
          <div>
            <p className="eyebrow">Asistente de cine · Ejecución local</p>
            <h1 className="aipage-title display">CineVerso AI</h1>
            <p className="aipage-lead">
              Pregúntale por películas, repartos, directores, dónde verlas en España o qué cines tienes cerca.
              La IA generativa funciona <strong>en local con Ollama</strong>: tus consultas no se envían a proveedores de IA externos.
              Las respuestas se apoyan en los datos reales de CineVerso (TMDB, JustWatch vía TMDB, OpenStreetMap y Wikidata).
            </p>
            <div className="aipage-pills">
              <span className="badge">🔒 Privado por diseño</span>
              <span className="badge">🎬 Datos reales, sin inventar</span>
              <span className="badge">⚡ Funciona también sin Ollama</span>
            </div>
          </div>

          <aside className="aipage-arch glass" aria-labelledby="aipage-arch-title">
            <h2 id="aipage-arch-title">Cómo funciona</h2>
            <ol className="aipage-flow">
              <li className="aipage-node"><span className="aipage-node__ic" aria-hidden="true">🖥️</span><div><strong>Tu navegador</strong><span>Interfaz de CineVerso</span></div></li>
              <li className="aipage-link" aria-hidden="true" />
              <li className="aipage-node"><span className="aipage-node__ic" aria-hidden="true">🧩</span><div><strong>Backend local de CineVerso</strong><span>Detecta la intención y consulta los datos</span></div></li>
              <li className="aipage-link" aria-hidden="true" />
              <li className="aipage-node"><span className="aipage-node__ic" aria-hidden="true">🦙</span><div><strong>Ollama en la misma máquina</strong><span>Redacta la respuesta con un modelo local</span></div></li>
            </ol>
            <p className="aipage-arch__note">
              Un despliegue público solo tiene IA generativa si su backend puede alcanzar una instancia de Ollama.
              Si no la encuentra, CineVerso responde con su motor de búsqueda (sin IA generativa) y lo indica en cada respuesta.
              ¿Tienes el backend en tu equipo? <Link to="/estado">Conéctalo desde Estado</Link>.
            </p>
          </aside>
        </section>

        <div className="aipage-features">
          <div className="aipage-feature"><h3>Respuestas con resultados</h3><p>Fichas de películas, personas, plataformas y cines directamente en la conversación, con acceso a cada ficha.</p></div>
          <div className="aipage-feature"><h3>Navega por voz… o por texto</h3><p>Pide «Enséñame mis favoritos» o «Busca cines de Sevilla» y CineVerso abre la sección correspondiente.</p></div>
          <div className="aipage-feature"><h3>Honesto con los datos</h3><p>Si una fuente no está disponible (horarios, plataformas), lo dice claramente en lugar de inventar.</p></div>
        </div>

        <section className="aipage-chat" aria-label="Chat con CineVerso AI">
          <AIChat ask={ask} />
        </section>
      </div>
    </div>
  );
}
