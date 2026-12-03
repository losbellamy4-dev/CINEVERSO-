import React, { useState } from 'react';
import { store, useFavorite } from '../lib/store.js';

export default function FavButton({ movie, withLabel = false, className = '' }) {
  const fav = useFavorite(movie?.id);
  const [burst, setBurst] = useState(0);
  if (!movie) return null;
  const onClick = (e) => {
    e.preventDefault(); e.stopPropagation();
    const now = store.toggleFavorite(movie);
    if (now) setBurst((b) => b + 1);
  };
  return (
    <button type="button" className={`fav-btn ${fav ? 'is-fav' : ''} ${withLabel ? 'btn btn-glass' : 'btn-icon'} ${className}`}
      onClick={onClick} aria-pressed={fav} aria-label={fav ? `Quitar ${movie.title} de favoritos` : `Añadir ${movie.title} a favoritos`}>
      <span className="fav-heart" key={burst}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 21s-7.5-4.6-10-9.3C.4 8.4 2.3 4.5 6 4.1c2.1-.2 3.9.9 6 3.1 2.1-2.2 3.9-3.3 6-3.1 3.7.4 5.6 4.3 4 7.6C19.5 16.4 12 21 12 21z" /></svg>
        {burst > 0 && fav && <span className="fav-burst" aria-hidden="true" />}
      </span>
      {withLabel && <span>{fav ? 'En favoritos' : 'Añadir a favoritos'}</span>}
    </button>
  );
}
