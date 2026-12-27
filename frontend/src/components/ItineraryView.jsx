import React, { useMemo, useState } from 'react';
import { Clock, ChevronDown, ChevronUp, Flag, Car, BedDouble, Info, X } from 'lucide-react';
import RouteMap from './Map';
import StatTile from './StatTile';
import WorkspaceDock from './WorkspaceDock';
import { pinFor, RETURN_PIN } from '../constants/pins';
import './ItineraryView.css';

const formatDuration = (mins) => {
  const total = Math.max(0, Math.round(mins));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
};

/**
 * Interactive Map + Day-by-Day Schedule Timeline.
 * Shared by SmartItinerary (authenticated) and SharedTrip (public).
 */
const ItineraryView = ({
  itinerary = [],
  locations = [],
  mode = 'roundtrip',
  durationMatrix = [],
  routeGeometry = [],
  totalDistanceKm = 0,
  title,
  subtitle,
  dockNav = null,
}) => {
  const [selectedIdx, setSelectedIdx] = useState(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const extendedItinerary = useMemo(() => {
    if (!Array.isArray(itinerary) || itinerary.length === 0 || !locations.length) return [];

    // Map each non-spillover row to its corresponding location index so map pins sync accurately.
    const result = [];
    let stopCursor = 0;
    for (const stop of itinerary) {
      const isSpillover = stop.isTravelDay || stop.isStayDay;
      const mappedIdx = isSpillover
        ? Math.max(0, stopCursor - 1)
        : Math.min(stopCursor, locations.length - 1);
      if (!isSpillover) stopCursor += 1;
      result.push({ ...stop, globalIndex: mappedIdx });
    }

    if (mode === 'oneway') return result;

    const lastStop = result[result.length - 1];
    const startLoc = locations[0];

    let retMins = 0;
    if (durationMatrix.length > 0) {
      const lastLoc = locations[locations.length - 1];
      const rawVal = durationMatrix[lastLoc.originalIdx]?.[startLoc.originalIdx] || 0;
      retMins = Math.round(rawVal / 60);
    }

    let returnArrival = '';
    let returnDay = lastStop.day;
    if (lastStop.departure) {
      const [h, m] = lastStop.departure.split(':').map(Number);
      const totalMins = h * 60 + m + retMins;
      const newH = Math.floor(totalMins / 60) % 24;
      const newM = totalMins % 60;

      if (totalMins >= 24 * 60) returnDay += 1;

      returnArrival = `${String(newH).padStart(2, '0')}:${String(newM).padStart(2, '0')}`;
    }

    result.push({
      day: returnDay,
      arrival: returnArrival,
      place: startLoc.name,
      stayMinutes: 0,
      departure: null,
      travelMinutes: retMins,
      isReturn: true,
      globalIndex: 0,
    });

    return result;
  }, [itinerary, locations, durationMatrix, mode]);

  const groupedItinerary = useMemo(() => {
    const byDay = new Map();
    extendedItinerary.forEach((stop) => {
      if (!byDay.has(stop.day)) byDay.set(stop.day, []);
      byDay.get(stop.day).push(stop);
    });

    return Array.from(byDay.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([day, stops]) => ({ day, stops }));
  }, [extendedItinerary]);

  const [expandedDays, setExpandedDays] = useState(() => {
    if (!extendedItinerary || extendedItinerary.length === 0) return {};
    const days = [...new Set(extendedItinerary.map((s) => s.day))];
    return Object.fromEntries(days.map((d) => [d, true]));
  });

  const itineraryTotals = useMemo(() => {
    if (!extendedItinerary.length) return null;
    const totalTravelMinutes = extendedItinerary.reduce((sum, s) => sum + (s.travelMinutes || 0), 0);
    const totalVisitMinutes = extendedItinerary.reduce((sum, s) => sum + (s.stayMinutes || 0), 0);
    return {
      totalDays: groupedItinerary.length,
      totalTravelMinutes,
      totalVisitMinutes,
      totalTripMinutes: totalTravelMinutes + totalVisitMinutes,
    };
  }, [extendedItinerary, groupedItinerary]);

  const toggleDay = (day) => {
    setExpandedDays((prev) => ({ ...prev, [day]: !prev[day] }));
  };

  if (locations.length === 0 || itinerary.length === 0) return null;

  return (
    <main className="workspace">
      <div className="workspace-map">
        <RouteMap
          locations={locations}
          routePath={locations}
          roadPath={routeGeometry}
          showPreviewLine
          mode={mode}
          selectedIndex={selectedIdx}
          onSelectStop={(idx) => setSelectedIdx((prev) => (prev === idx ? null : idx))}
          dockCollapsed={dockCollapsed}
        />
        {selectedIdx !== null && (
          <button
            type="button"
            className="map-selection-pill"
            onClick={() => setSelectedIdx(null)}
          >
            <span>Stop {selectedIdx + 1} highlighted</span>
            <X size={13} strokeWidth={2} />
          </button>
        )}
      </div>

      <WorkspaceDock
        wide
        collapsed={dockCollapsed}
        onToggleCollapse={() => setDockCollapsed((c) => !c)}
        reopenLabel="Schedule"
      >
        {({ collapseButton }) => (
          <>
            <div className="dock-header">
              <div className="dock-header-row">
                <h1 className="dock-title truncate">{title || 'Schedule'}</h1>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setNotesOpen((v) => !v)}
                    aria-expanded={notesOpen}
                  >
                    <Info size={14} strokeWidth={1.75} />
                    <span>Legend</span>
                  </button>
                  {collapseButton}
                </div>
              </div>
              {subtitle && <p className="dock-sub">{subtitle}</p>}
              {dockNav}
            </div>

            {notesOpen && (
              <div className="it-notes">
                <ul className="it-notes-list">
                  <li><strong>En route</strong> — full day spent driving with no sightseeing stops</li>
                  <li><strong>Staying here</strong> — extra day at a multi-day stop</li>
                  <li><strong>0m drive</strong> — consecutive stops in the same area</li>
                  <li><strong>Drive times</strong> — without live traffic, so Google Maps can show longer times</li>
                  <li><strong>~ estimated</strong> — straight-line estimate where road data was unavailable</li>
                </ul>
              </div>
            )}

            {itineraryTotals && (
              <div className="it-stats">
                <StatTile label="Dist." value={`${Number(totalDistanceKm).toFixed(1)}km`} color="var(--accent-ink)" />
                <StatTile label="Days" value={itineraryTotals.totalDays} color="var(--origin-ink)" />
                <StatTile label="Drive" value={formatDuration(itineraryTotals.totalTravelMinutes)} color="var(--sky-ink)" />
                <StatTile label="Visit" value={formatDuration(itineraryTotals.totalVisitMinutes)} color="var(--teal-ink)" />
                <StatTile label="Total" value={formatDuration(itineraryTotals.totalTripMinutes)} />
              </div>
            )}

            <div className="dock-scroll">
              <div className="it-days">
                {groupedItinerary.map(({ day, stops }) => {
                  const isExpanded = expandedDays[day] !== false;
                  return (
                    <section key={day} className="day-section">
                      <button
                        type="button"
                        className="day-head"
                        onClick={() => toggleDay(day)}
                        aria-expanded={isExpanded}
                      >
                        <span className="day-badge">Day {day}</span>
                        <span className="day-count num">
                          {stops.length} {stops.length === 1 ? 'entry' : 'entries'}
                        </span>
                        {isExpanded ? <ChevronUp size={15} strokeWidth={1.75} /> : <ChevronDown size={15} strokeWidth={1.75} />}
                      </button>

                      {isExpanded && (
                        <div className="day-body">
                          {stops.map((stop, i) => {
                            const isLast = i === stops.length - 1;
                            const globalIdx = stop.globalIndex;
                            const isReadonlyRow = stop.isTravelDay || stop.isStayDay;
                            const isSelected = !isReadonlyRow && selectedIdx === globalIdx;
                            const pin = stop.isReturn ? RETURN_PIN : pinFor(globalIdx);

                            const rowContent = (
                              <>
                                <span className="it-time num">{stop.arrival || '—'}</span>
                                <span className="it-pin" style={{ background: pin.bg, color: pin.fg }}>
                                  {stop.isTravelDay ? (
                                    <Car size={12} strokeWidth={1.75} />
                                  ) : stop.isStayDay ? (
                                    <BedDouble size={12} strokeWidth={1.75} />
                                  ) : stop.isReturn ? (
                                    <Flag size={12} strokeWidth={1.75} />
                                  ) : (
                                    globalIdx + 1
                                  )}
                                </span>
                                <div className="it-info">
                                  <div className="it-place">{stop.place}</div>
                                  <div className="it-sub">
                                    {stop.isTravelDay
                                      ? `En route · ${formatDuration(stop.travelMinutes)} driving today${stop.estimatedTravel ? ' (~ estimated)' : ''}`
                                      : stop.isStayDay
                                        ? 'Staying here'
                                        : stop.isReturn
                                          ? 'Return to origin'
                                          : `Stay ${stop.stayMinutes} min · departs ${stop.departure}`}
                                  </div>
                                </div>
                              </>
                            );

                            return (
                              <div key={`${day}-${i}`}>
                                {isReadonlyRow ? (
                                  <div className="it-row it-row-travel">{rowContent}</div>
                                ) : (
                                  <button
                                    type="button"
                                    className={`it-row${isSelected ? ' is-selected' : ''}`}
                                    onClick={() => setSelectedIdx(selectedIdx === globalIdx ? null : globalIdx)}
                                    aria-pressed={isSelected}
                                  >
                                    {rowContent}
                                  </button>
                                )}

                                {!isLast && (
                                  <div className="drive-chip">
                                    <span className="drive-line" aria-hidden="true" />
                                    <Clock size={11} strokeWidth={1.75} aria-hidden="true" />
                                    <span className="num">{formatDuration(stops[i + 1].travelMinutes)}</span>
                                    <span>drive</span>
                                    {stops[i + 1].estimatedTravel && (
                                      <span
                                        className="badge badge-amber"
                                        title="Road distance unavailable for this leg; straight-line estimate used"
                                      >
                                        ~ est.
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </WorkspaceDock>
    </main>
  );
};

export default ItineraryView;
