import React from 'react';
import Reveal from './Reveal.jsx';

export default function Section({ eyebrow, title, subtitle, action, id, className = '', children }) {
  return (
    <section className={`section ${className}`} id={id}>
      <div className="container">
        {(title || eyebrow) && (
          <Reveal className="section-head">
            <div>
              {eyebrow && <p className="eyebrow">{eyebrow}</p>}
              {title && <h2 className="section-title display">{title}</h2>}
              {subtitle && <p className="section-sub muted">{subtitle}</p>}
            </div>
            {action && <div className="section-action">{action}</div>}
          </Reveal>
        )}
        {children}
      </div>
    </section>
  );
}
