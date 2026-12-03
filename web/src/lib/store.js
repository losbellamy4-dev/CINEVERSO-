// Favoritos, vistas y preferencias persistentes (localStorage) con suscripción reactiva.
import { useSyncExternalStore } from 'react';

const listeners = new Set();
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { localStorage.setItem(k, JSON.stringify(v)); listeners.forEach((l) => l()); };
let snapshot = { favorites: read('cv_favorites', []), seen: read('cv_seen', []) };
const refresh = () => { snapshot = { favorites: read('cv_favorites', []), seen: read('cv_seen', []) }; };
window.addEventListener('storage', () => { refresh(); listeners.forEach((l) => l()); });

const slim = (m) => ({ id: m.id, title: m.title, originalTitle: m.originalTitle, year: m.year, poster: m.poster, posterSmall: m.posterSmall, backdrop: m.backdrop, rating: m.rating, votes: m.votes, genres: m.genres, genreIds: m.genreIds, overview: m.overview, releaseDate: m.releaseDate, savedAt: new Date().toISOString() });

export const store = {
  subscribe(l) { listeners.add(l); return () => listeners.delete(l); },
  get: () => snapshot,
  isFavorite: (id) => snapshot.favorites.some((m) => m.id === id),
  toggleFavorite(movie) {
    const favs = snapshot.favorites.some((m) => m.id === movie.id) ? snapshot.favorites.filter((m) => m.id !== movie.id) : [slim(movie), ...snapshot.favorites];
    write('cv_favorites', favs); refresh(); listeners.forEach((l) => l());
    return favs.some((m) => m.id === movie.id);
  },
  removeFavorite(id) { write('cv_favorites', snapshot.favorites.filter((m) => m.id !== id)); refresh(); listeners.forEach((l) => l()); },
  isSeen: (id) => snapshot.seen.some((m) => m.id === id),
  toggleSeen(movie) {
    const seen = snapshot.seen.some((m) => m.id === movie.id) ? snapshot.seen.filter((m) => m.id !== movie.id) : [slim(movie), ...snapshot.seen];
    write('cv_seen', seen); refresh(); listeners.forEach((l) => l());
  },
};
store.subscribe(refresh);

export function useStore() { return useSyncExternalStore(store.subscribe, store.get); }
export function useFavorite(id) {
  const s = useStore();
  return s.favorites.some((m) => m.id === id);
}
