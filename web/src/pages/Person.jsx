import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { fmtDate } from '../lib/format.js';
import Section from '../components/Section.jsx';
import MovieGrid from '../components/MovieGrid.jsx';
import { PageLoader, ErrorState, EmptyState } from '../components/Feedback.jsx';
import '../styles/pages/detail.css';

const DEPT = { Acting: 'Interpretación', Directing: 'Dirección', Writing: 'Guion', Production: 'Producción', Sound: 'Sonido', Camera: 'Fotografía', Editing: 'Montaje' };

export default function Person() {
  const { id } = useParams();
  const [state, setState] = useState({ loading: true, error: null, data: null });
  const [bioOpen, setBioOpen] = useState(false);
  const [tab, setTab] = useState(null);

  const load = () => {
    setState({ loading: true, error: null, data: null });
    api.person(id).then((data) => {
      setState({ loading: false, error: null, data });
      setTab(data.directed?.length > data.acted?.length / 3 ? 'directed' : 'acted');
      document.title = `${data.name} · CineVerso`;
    }).catch((error) => setState({ loading: false, error, data: null }));
  };
  useEffect(load, [id]);

  if (state.loading) return <PageLoader />;
  if (state.error) return <div className="container" style={{ paddingTop: 40 }}><ErrorState error={state.error} onRetry={load} /></div>;
  const p = state.data;
  const directed = p.directed || [], acted = p.acted || [];
  const initials = p.name.split(' ').map((w) => w[0]).slice(0, 2).join('');
  const list = tab === 'directed' ? directed : acted;

  return (
    <div className="person">
      <header className="person-hero">
        <div className="container person-hero__inner">
          <div className="person-photo">
            {p.photo ? <img src={p.photo} alt={`Fotografía de ${p.name}`} decoding="async" /> : <span className="person-photo__initials" aria-hidden="true">{initials}</span>}
          </div>
          <div className="person-info">
            <p className="eyebrow">{DEPT[p.department] || p.department || 'Cine'}</p>
            <h1 className="person-name display">{p.name}</h1>
            <ul className="person-facts">
              {p.birthday && <li>Nacimiento: <strong>{fmtDate(p.birthday)}</strong></li>}
              {p.deathday && <li>Fallecimiento: <strong>{fmtDate(p.deathday)}</strong></li>}
              {p.placeOfBirth && <li>📍 {p.placeOfBirth}</li>}
            </ul>
            <div className="person-stats">
              <div className="person-stat"><b>{directed.length}</b><span>como director/a</span></div>
              <div className="person-stat"><b>{acted.length}</b><span>como intérprete</span></div>
            </div>
            {p.biography ? (
              <div className={`person-bio ${bioOpen ? '' : 'is-clamped'}`}>
                <p className="person-bio__text">{p.biography}</p>
                {p.biography.length > 500 && (
                  <button type="button" className="btn btn-ghost btn-sm person-bio__toggle" onClick={() => setBioOpen((o) => !o)} aria-expanded={bioOpen}>
                    {bioOpen ? 'Mostrar menos' : 'Leer biografía completa'}
                  </button>
                )}
              </div>
            ) : <p className="muted">TMDB no tiene biografía disponible para esta persona.</p>}
            <p className="small muted">Fuente: TMDB · Filmografía desde 1970</p>
          </div>
        </div>
      </header>

      <Section
        eyebrow="Filmografía"
        title={tab === 'directed' ? 'Como director/a' : 'Como intérprete'}
        action={(directed.length > 0 && acted.length > 0) ? (
          <div className="movies-chipset" role="tablist">
            <button role="tab" aria-selected={tab === 'acted'} className={`chip ${tab === 'acted' ? 'is-active' : ''}`} onClick={() => setTab('acted')}>Intérprete ({acted.length})</button>
            <button role="tab" aria-selected={tab === 'directed'} className={`chip ${tab === 'directed' ? 'is-active' : ''}`} onClick={() => setTab('directed')}>Dirección ({directed.length})</button>
          </div>
        ) : null}
      >
        {list.length ? <MovieGrid movies={list} /> : <EmptyState title="Sin películas desde 1970" text="TMDB no registra películas de esta persona en este apartado." action={<Link to="/peliculas" className="btn btn-ghost">Explorar el catálogo</Link>} />}
      </Section>
    </div>
  );
}
