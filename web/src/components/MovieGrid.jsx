import React from 'react';
import MovieCard from './MovieCard.jsx';
import { Skeleton } from './Feedback.jsx';

export default function MovieGrid({ movies = [], loading = false, skeleton = 12, size = 'md' }) {
  return (
    <div className={`movie-grid size-${size}`}>
      {movies.map((m, i) => (
        <div className="grid-item" key={`${m.id}-${i}`} style={{ '--i': i % 12 }}><MovieCard movie={m} size={size} /></div>
      ))}
      {loading && Array.from({ length: skeleton }, (_, i) => (
        <div className="grid-item" key={`sk-${i}`}><div className={`movie-card size-${size} is-skeleton`}><Skeleton h="100%" radius={16} /></div></div>
      ))}
    </div>
  );
}
