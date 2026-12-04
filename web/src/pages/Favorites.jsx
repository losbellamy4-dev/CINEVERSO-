import React, { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { store, useStore } from '../lib/store.js';
import { fmtRating } from '../lib/format.js';
import MovieCard from '../components/MovieCard.jsx';
import { EmptyState } from '../components/Feedback.jsx';
import '../styles/pages/favorites.css';

const SORTS = [
  ['added', 'Fecha añadida'], ['title', 'Título'], ['rating', 'Nota'], ['year', 'Año'],
];

export default function Favorites() {
  const { favorites, seen } = useStore();
  const [tab, setTab] = useState('favorites');
  const [sort, setSort] = useState('added');
  const [genre, setGenre] = useState('');
  const [leaving, setLeaving] = useState(new Set());
  const [msg, setMsg] = useState('');
  const fileRef = useRef(null);
  const list = tab === 'favorites' ? favorites : seen;

  const genres = useMemo(() => [...new Set(list.flatMap((m) => m.genres || []))].sort((a, b) => a.localeCompare(b, 'es')), [list]);
  const shown = useMemo(() => {
    let l = genre ? list.filter((m) => m.genres?.includes(genre)) : [...list];
    if (sort === 'title') l.sort((a, b) => a.title.localeCompare(b.title, 'es'));
    else if (sort === 'rating') l.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    else if (sort === 'year') l.sort((a, b) => (b.year || 0) - (a.year || 0));
    return l;
  }, [list, sort, genre]);
  const avg = list.length ? list.reduce((s, m) => s + (Number(m.rating) || 0), 0) / list.length : 0;

  const remove = (m) => {
    setLeaving((s) => new Set(s).add(m.id));
    setTimeout(() => {
      if (tab === 'favorites') store.removeFavorite(m.id); else store.toggleSeen(m);
      setLeaving((s) => { const n = new Set(s); n.delete(m.id); return n; });
    }, 380);
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify({ app: 'CineVerso', exportedAt: new Date().toISOString(), favorites, seen }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `cineverso-favoritos-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const importJson = async (e) => {
    const file = e.target.files?.[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const valid = (arr) => (Array.isArray(arr) ? arr.filter((m) => m && Number.isFinite(Number(m.id)) && typeof m.title === 'string') : []);
      let added = 0;
      for (const m of valid(data.favorites)) if (!store.isFavorite(m.id)) { store.toggleFavorite(m); added++; }
      for (const m of valid(data.seen)) if (!store.isSeen(m.id)) store.toggleSeen(m);
      setMsg(`Importación completada: ${added} favoritos nuevos.`);
    } catch { setMsg('El archivo no es una exportación válida de CineVerso.'); }
    e.target.value = '';
  };

  return (
    <div className="favs container">
      <header className="favs-head">
        <div>
          <p className="eyebrow">Tu colección personal</p>
          <h1 className="display favs-title">Mis <span>favoritos</span></h1>
          <p className="muted">Se guardan en este navegador y siguen aquí cuando vuelvas.</p>
        </div>
        <div className="favs-stats">
          <div className="favs-stat"><b>{favorites.length}</b><span>favoritos</span></div>
          <div className="favs-stat"><b>{seen.length}</b><span>vistas</span></div>
          <div className="favs-stat"><b>{list.length ? fmtRating(avg) : '–'}</b><span>nota media</span></div>
        </div>
      </header>

      <div className="favs-toolbar">
        <div className="favs-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'favorites'} className={`favs-tab ${tab === 'favorites' ? 'is-active' : ''}`} onClick={() => { setTab('favorites'); setGenre(''); }}>❤️ Favoritos <em>{favorites.length}</em></button>
          <button role="tab" aria-selected={tab === 'seen'} className={`favs-tab ${tab === 'seen' ? 'is-active' : ''}`} onClick={() => { setTab('seen'); setGenre(''); }}>👁 Vistas <em>{seen.length}</em></button>
        </div>
        <div className="favs-controls">
          <select className="select" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Ordenar">
            {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          {genres.length > 1 && (
            <select className="select" value={genre} onChange={(e) => setGenre(e.target.value)} aria-label="Filtrar por género">
              <option value="">Todos los géneros</option>
              {genres.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          )}
          <button className="btn btn-ghost btn-sm" onClick={exportJson} disabled={!favorites.length && !seen.length}>⬇ Exportar</button>
          <button className="btn btn-ghost btn-sm" onClick={() => fileRef.current?.click()}>⬆ Importar</button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={importJson} />
        </div>
      </div>
      {msg && <p className="favs-msg" role="status">{msg}</p>}

      {shown.length ? (
        <div className="favs-grid">
          {shown.map((m, i) => (
            <div key={m.id} className={`favs-item ${leaving.has(m.id) ? 'is-leaving' : ''}`} style={{ '--i': i % 14 }}>
              <MovieCard movie={m} />
              <button className="favs-remove" onClick={() => remove(m)} aria-label={`Quitar ${m.title}`}>✕ Quitar</button>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={tab === 'favorites' ? '💔' : '👀'}
          title={tab === 'favorites' ? 'Aún no tienes favoritos' : 'Todavía no has marcado películas como vistas'}
          text={tab === 'favorites' ? 'Pulsa el corazón de cualquier cartel o ficha para guardarla aquí.' : 'Usa el botón del ojo en los carteles para llevar la cuenta de lo que ya has visto.'}
          action={<div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}><Link to="/peliculas" className="btn btn-primary">Explorar películas</Link><Link to="/recomendador" className="btn btn-ghost">¿Qué vemos hoy?</Link></div>}
        />
      )}
    </div>
  );
}
