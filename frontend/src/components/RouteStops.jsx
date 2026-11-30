import React from 'react';
import { Flag } from 'lucide-react';
import { pinFor, RETURN_PIN } from '../constants/pins';
import './RouteStops.css';

/**
 * Vertical stop sequence with per-leg and cumulative road distances.
 */
const RouteStops = ({ stops, selectedIdx, onSelect }) => (
  <ol className="route-timeline">
    {stops.map((loc, i) => {
      const isLast = i === stops.length - 1;
      const mapIndex = loc.isReturn ? 0 : i;
      const isSelected = selectedIdx === mapIndex;
      const pin = loc.isReturn ? RETURN_PIN : pinFor(i);
      const hasDist = loc.accumulated != null;
      const seg =
        hasDist && i > 0 && stops[i - 1].accumulated != null
          ? parseFloat(loc.accumulated) - parseFloat(stops[i - 1].accumulated)
          : 0;

      return (
        <li key={`${loc.id ?? loc.name}-${i}`} className="rt-item-wrap">
          <button
            type="button"
            className={`rt-item${isSelected ? ' is-selected' : ''}`}
            onClick={() => onSelect(i)}
            aria-pressed={isSelected}
          >
            <div className="rt-rail" aria-hidden="true">
              <span className="rt-pin" style={{ background: pin.bg, color: pin.fg }}>
                {loc.isReturn ? <Flag size={11} strokeWidth={2} /> : i + 1}
              </span>
              {!isLast && <span className="rt-line" />}
            </div>

            <div className="rt-body">
              <div className="rt-name truncate">{loc.name}</div>
              <div className="rt-meta">
                {loc.isStart && <span className="badge badge-origin">Origin</span>}
                {loc.isReturn && <span className="badge badge-amber">Return</span>}
                {seg > 0 && <span className="num">+{seg.toFixed(2)} km</span>}
                {loc.isEstimatedLeg && (
                  <span
                    className="badge badge-amber"
                    title="Road distance unavailable for this leg; straight-line estimate used"
                  >
                    ~ est.
                  </span>
                )}
              </div>
            </div>

            <div className="rt-dist num">
              {hasDist ? (
                <>
                  {loc.accumulated} km
                  <small>total</small>
                </>
              ) : (
                <small>draft</small>
              )}
            </div>
          </button>
        </li>
      );
    })}
  </ol>
);

export default RouteStops;
