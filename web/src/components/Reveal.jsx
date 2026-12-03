import React from 'react';
import useInView from '../hooks/useInView.js';

export default function Reveal({ as: Tag = 'div', delay = 0, className = '', children, ...rest }) {
  const [ref, inView] = useInView({ once: true });
  return (
    <Tag ref={ref} className={`reveal ${inView ? 'is-in' : ''} ${className}`} style={{ '--reveal-delay': `${delay}ms`, ...(rest.style || {}) }} {...rest}>
      {children}
    </Tag>
  );
}
