import React, { useRef, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import MovieCard from './MovieCard.jsx';
import UpdatedAt from './UpdatedAt.jsx';
import Reveal from './Reveal.jsx';
import { Skeleton } from './Feedback.jsx';

export default function MovieRow({ title, eyebrow, subtitle, movies = [], loading = false, to, updatedAt, stale, size = 'md', ranked = false }) {
  const track = useRef(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const update = () => {
    const el = track.current; if (!el) return;
    setEdges({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8 });
  };
  useEffect(update, [movies.length]);
  const scroll = (dir) => { const el = track.current; el?.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: 'smooth' }); };
  if (!loading && !movies.length) return null;
  return (
    <section className={`movie-row ${ranked ? 'is-ranked' : ''}`}>
      <div className="container">
        <Reveal className="row-head">
          <div>
            {eyebrow && <p className="eyebrow">{eyebrow}</p>}
            <h2 className="row-title display">{title}</h2>
            {subtitle && <p className="muted row-sub">{subtitle}</p>}
            {updatedAt !== undefined && <UpdatedAt iso={updatedAt} stale={stale} source="TMDB" />}
          </div>
          <div className="row-controls">
            {to && <Link to={to} className="btn btn-ghost btn-sm">Ver todo →</Link>}
            <button className="btn-icon row-arrow" onClick={() => scroll(-1)} disabled={edges.start} aria-label="Anterior">‹</button>
            <button className="btn-icon row-arrow" onClick={() => scroll(1)} disabled={edges.end} aria-label="Siguiente">›</button>
          </div>
        </Reveal>
      </div>
      <div className={`row-track-wrap ${edges.start ? '' : 'fade-start'} ${edges.end ? '' : 'fade-end'}`}>
        <div className="row-track" ref={track} onScroll={update}>
          {loading
            ? Array.from({ length: 8 }, (_, i) => <div key={i} className={`movie-card size-${size} is-skeleton`}><Skeleton h="100%" radius={16} /></div>)
            : movies.map((m, i) => <MovieCard key={m.id} movie={m} size={size} rank={ranked ? i + 1 : undefined} />)}
        </div>
      </div>
    </section>
  );
}
