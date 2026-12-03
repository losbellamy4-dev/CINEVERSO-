import React from 'react';
import { Link } from 'react-router-dom';

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div>
          <Link to="/" className="brand"><span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span><span className="brand-name">CINE<b>VERSO</b></span></Link>
          <p className="muted small">Tu universo de cine: catálogo desde 1970, cines de España, dónde ver cada película y una IA que se ejecuta en tu propio equipo.</p>
        </div>
        <div>
          <h4>Explorar</h4>
          <Link to="/peliculas">Películas</Link><Link to="/categorias">Categorías</Link><Link to="/cines">Cines de España</Link><Link to="/donde-ver">¿Dónde ver?</Link>
        </div>
        <div>
          <h4>Para ti</h4>
          <Link to="/recomendador">¿Qué vemos hoy?</Link><Link to="/favoritos">Favoritos</Link><Link to="/ai">CineVerso AI</Link><Link to="/estado">Estado y actualización</Link>
        </div>
        <div className="footer-sources">
          <h4>Fuentes de datos</h4>
          <p className="small muted">Datos de películas e imágenes: <a href="https://www.themoviedb.org" target="_blank" rel="noopener noreferrer">TMDB</a>. Este producto usa la API de TMDB pero no está respaldado ni certificado por TMDB.</p>
          <p className="small muted">Disponibilidad en plataformas: JustWatch (vía TMDB). Cines: © colaboradores de <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> y Wikidata.</p>
        </div>
      </div>
      <div className="container footer-bottom small muted">© {new Date().getFullYear()} CineVerso · Hecho con pasión por el cine</div>
    </footer>
  );
}
