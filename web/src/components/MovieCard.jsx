import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import useTilt from '../hooks/useTilt.js';
import FavButton from './FavButton.jsx';
import { store, useStore } from '../lib/store.js';
import { fmtRating, withTransition, isTouch } from '../lib/format.js';

export default function MovieCard({ movie, size = 'md', rank }) {
  const navigate = useNavigate();
  const ref = useTilt({ max: 9, scale: 1.05 });
  const [revealed, setRevealed] = useState(false);
  const { seen } = useStore();
  if (!movie) return null;
  const isSeen = seen.some((m) => m.id === movie.id);
  const open = () => withTransition(() => navigate(`/pelicula/${movie.id}`));
  const onClick = (e) => {
    if (e.target.closest('button')) return;
    if (isTouch() && !revealed) { setRevealed(true); return; } // 1er toque: revela
    open();
  };
  const onKey = (e) => { if (e.key === 'Enter') open(); };
  const rating = Number(movie.rating) || 0;
  return (
    <article
      ref={ref}
      className={`movie-card size-${size} ${revealed ? 'is-revealed' : ''} ${rank ? 'has-rank' : ''}`}
      onClick={onClick} onKeyDown={onKey} tabIndex={0} role="link"
      aria-label={`${movie.title}${movie.year ? ` (${movie.year})` : ''}, nota ${fmtRating(rating)}`}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setRevealed(false); }}
    >
      {rank && <span className="card-rank" aria-hidden="true">{rank}</span>}
      <div className="card-inner">
        <div className="card-poster" style={{ viewTransitionName: `poster-${movie.id}` }}>
          {movie.poster ? (
            <img src={size === 'sm' ? movie.posterSmall || movie.poster : movie.poster} alt="" loading="lazy" decoding="async" />
          ) : (
            <div className="card-noposter"><span>{movie.title}</span></div>
          )}
          <span className="card-glare" aria-hidden="true" />
        </div>
        <div className={`card-score ${rating >= 7.5 ? 'is-high' : rating >= 6 ? 'is-mid' : 'is-low'}`} aria-hidden="true">★ {fmtRating(rating)}</div>
        {isSeen && <div className="card-seen" title="Ya vista">✓ Vista</div>}
        <div className="card-overlay">
          <div className="card-meta">
            <h3 className="card-title">{movie.title}</h3>
            <p className="card-sub">{[movie.year, movie.genres?.slice(0, 2).join(' · ')].filter(Boolean).join(' · ')}</p>
            {size !== 'sm' && movie.overview && <p className="card-overview">{movie.overview}</p>}
          </div>
          <div className="card-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={(e) => { e.stopPropagation(); open(); }}>Ver ficha</button>
            <FavButton movie={movie} />
            <button type="button" className={`btn-icon seen-btn ${isSeen ? 'is-on' : ''}`} aria-pressed={isSeen}
              aria-label={isSeen ? 'Desmarcar como vista' : 'Marcar como vista'} title={isSeen ? 'Vista' : 'Marcar como vista'}
              onClick={(e) => { e.stopPropagation(); store.toggleSeen(movie); }}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M1.5 12S5.5 4.5 12 4.5 22.5 12 22.5 12 18.5 19.5 12 19.5 1.5 12 1.5 12zm10.5 4a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" /></svg>
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
