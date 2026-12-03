import React from 'react';
import { NavLink } from 'react-router-dom';
import { useStore } from '../lib/store.js';

const Icon = ({ d }) => <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d={d} /></svg>;

export default function MobileNav() {
  const { favorites } = useStore();
  const items = [
    { to: '/', label: 'Inicio', d: 'M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z' },
    { to: '/peliculas', label: 'Películas', d: 'M4 4h16v16H4zM8 4v16M16 4v16M4 8h4M4 12h4M4 16h4M16 8h4M16 12h4M16 16h4' },
    { to: '/ai', label: 'IA', d: 'M12 2l2.2 6.6L21 11l-6.8 2.4L12 20l-2.2-6.6L3 11l6.8-2.4z', ai: true },
    { to: '/cines', label: 'Cines', d: 'M12 2a7 7 0 0 1 7 7c0 5-7 13-7 13S5 14 5 9a7 7 0 0 1 7-7zm0 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z' },
    { to: '/favoritos', label: 'Favoritos', d: 'M12 21s-7.5-4.6-10-9.3C.4 8.4 2.3 4.5 6 4.1c2.1-.2 3.9.9 6 3.1 2.1-2.2 3.9-3.3 6-3.1 3.7.4 5.6 4.3 4 7.6C19.5 16.4 12 21 12 21z', badge: favorites.length },
  ];
  return (
    <nav className="mobile-nav" aria-label="Navegación inferior">
      {items.map((it) => (
        <NavLink key={it.to} to={it.to} end={it.to === '/'} className={`mnav-item ${it.ai ? 'is-ai' : ''}`}>
          <span className="mnav-icon"><Icon d={it.d} />{it.badge > 0 && <span className="count-badge">{it.badge}</span>}</span>
          <span className="mnav-label">{it.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
