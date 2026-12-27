import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

/**
 * Accessible dialog with Esc/scrim dismissal, focus restore, and scroll containment.
 */
const Modal = ({ title, description, onClose, busy = false, size, children, actions }) => {
  const ref = useRef(null);
  const closeTimer = useRef(null);
  const [closing, setClosing] = useState(false);

  const requestClose = useCallback(() => {
    if (busy || closing) return;
    setClosing(true);
    closeTimer.current = window.setTimeout(() => {
      onClose();
    }, 150);
  }, [busy, closing, onClose]);

  const latest = useRef({ requestClose, busy });
  useEffect(() => {
    latest.current = { requestClose, busy };
  });

  useEffect(() => {
    const previous = document.activeElement;
    if (ref.current && !ref.current.contains(document.activeElement)) {
      ref.current.focus();
    }
    const onKey = (e) => {
      if (e.key === 'Escape' && !latest.current.busy) latest.current.requestClose();
      if (e.key !== 'Tab') return;
      const focusable = ref.current.querySelectorAll(
        'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]'
      );
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      const isOutside = !ref.current.contains(active) || active === ref.current;
      if (!first) {
        e.preventDefault();
      } else if (e.shiftKey && (isOutside || active === first)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (isOutside || active === last)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      if (closeTimer.current) window.clearTimeout(closeTimer.current);
      document.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, []);

  return (
    <div
      className={`scrim${closing ? ' is-closing' : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`modal${size === 'lg' ? ' modal-lg' : ''}`}
      >
        <div className="modal-head">
          <h2 className="modal-title">{title}</h2>
          <button
            type="button"
            className="icon-btn icon-btn-sm"
            onClick={requestClose}
            disabled={busy}
            aria-label="Close dialog"
          >
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>
        {description && <p className="modal-desc">{description}</p>}
        {children && <div className="modal-body">{children}</div>}
        {actions && <div className="modal-actions">{actions}</div>}
      </div>
    </div>
  );
};

export default Modal;
