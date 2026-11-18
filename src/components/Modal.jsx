import { useEffect } from 'react';

// Simple accessible dialog. Closes with Escape or the backdrop.
export default function Modal({ title, onClose, children, footer }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="card__head">
          <h2>{title}</h2>
          <button type="button" className="btn btn--sm" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="stack" style={{ gap: 14 }}>{children}</div>
        {footer && <div className="modal__footer">{footer}</div>}
      </div>
    </div>
  );
}
