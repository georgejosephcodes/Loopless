import React, { useState } from 'react';
import { PanelLeftClose, PanelLeftOpen, ChevronUp, ChevronDown } from 'lucide-react';

/**
 * Responsive floating dock on desktop (>= 960px) and 3-snap bottom sheet on mobile.
 * On mobile, tapping the handle cycles peek -> half -> full -> half.
 */
const WorkspaceDock = ({
  wide = false,
  collapsed = false,
  onToggleCollapse,
  reopenLabel = 'Show panel',
  children,
}) => {
  const [snap, setSnap] = useState('half'); // 'peek' | 'half' | 'full'

  const cycleSnap = () => {
    setSnap((prev) => (prev === 'peek' ? 'half' : prev === 'half' ? 'full' : 'peek'));
  };

  return (
    <>
      {collapsed && onToggleCollapse && (
        <button
          type="button"
          className="dock-reopen"
          onClick={onToggleCollapse}
          aria-label={reopenLabel}
        >
          <PanelLeftOpen size={16} strokeWidth={1.75} />
          <span>{reopenLabel}</span>
        </button>
      )}

      <aside
        className={`dock${wide ? ' is-wide' : ''}${collapsed ? ' is-collapsed' : ''}`}
        data-snap={snap}
      >
        <button
          type="button"
          className="sheet-handle-bar"
          onClick={cycleSnap}
          aria-label={`Panel height: ${snap}. Tap to resize.`}
        >
          <span className="sheet-grab-pill" aria-hidden="true" />
          {snap === 'full' ? (
            <ChevronDown size={14} strokeWidth={2} />
          ) : (
            <ChevronUp size={14} strokeWidth={2} />
          )}
        </button>

        {children({
          snap,
          setSnap,
          collapseButton: onToggleCollapse ? (
            <button
              type="button"
              className="icon-btn icon-btn-sm dock-collapse-btn"
              onClick={onToggleCollapse}
              title="Hide panel to inspect full map"
              aria-label="Hide panel"
            >
              <PanelLeftClose size={16} strokeWidth={1.75} />
            </button>
          ) : null,
        })}
      </aside>
    </>
  );
};

export default WorkspaceDock;

