import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';

// Alternativa visual si una imagen no carga
window.addEventListener('error', (e) => {
  const img = e.target;
  if (!img || img.tagName !== 'IMG' || img.dataset.fallbackDone) return;
  img.dataset.fallbackDone = '1';
  img.removeAttribute('srcset');
  img.src = img.dataset.fallback || '/fallback-poster.svg';
  img.classList.add('is-fallback');
}, true);

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
