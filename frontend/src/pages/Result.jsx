import React, { useMemo, useEffect, useRef, useState, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import toast from 'react-hot-toast';
import { ArrowLeft, CalendarClock, ExternalLink, X } from 'lucide-react';
import RouteMap from '../components/Map';
import AppBar from '../components/AppBar';
import Logo from '../components/Logo';
import Modal from '../components/Modal';
import RouteStops from '../components/RouteStops';
import StatTile from '../components/StatTile';
import SaveShareButtons from '../components/SaveShareButtons';
import WorkspaceDock from '../components/WorkspaceDock';
import TripChat from '../components/TripChat';
import { useApi, errorMessage } from '../lib/api';
import { buildPathWithDistances, calcTotalDriveSeconds, formatDriveMins } from '../utils/route';
import { buildGoogleMapsUrl } from '../utils/mapsExport';
import { TIME_OPTIONS } from '../utils/timeOptions';
// The schedule dialog uses the visit option styles from here.
import '../components/ItineraryView.css';

const VISIT_STYLES = {
  quick: { label: 'Quick visit', sublabel: '30 min', minutes: 30 },
  normal: { label: 'Standard visit', sublabel: '60 min', minutes: 60 },
  leisurely: { label: 'Unrushed visit', sublabel: '90 min', minutes: 90 },
  custom: { label: 'Custom', sublabel: '15 min – 24 hr', minutes: null },
};

const MAX_STOP_MINUTES = 1440;
const BASE_URL = import.meta.env.VITE_API_URL || '';

const Result = ({ onRestoreStops, onTripSaved }) => {
  const { state } = useLocation();
  const navigate = useNavigate();
  const authApi = useApi();

  const [selectedIdx, setSelectedIdx] = useState(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const [showItineraryModal, setShowItineraryModal] = useState(false);
  const [itineraryLoading, setItineraryLoading] = useState(false);
  const [itineraryError, setItineraryError] = useState('');
  const itineraryAbortRef = useRef(null);
  const [startTime, setStartTime] = useState(state?.settings?.startTime || '09:00');
  const [endTime, setEndTime] = useState(state?.settings?.endTime || '18:00');
  const [visitStyle, setVisitStyle] = useState(
    state?.settings?.visitStyle in VISIT_STYLES ? state.settings.visitStyle : 'normal'
  );
  const [customMinutesByStop, setCustomMinutesByStop] = useState(
    state?.settings?.customMinutesByStop && typeof state.settings.customMinutesByStop === 'object'
      ? state.settings.customMinutesByStop
      : {}
  );

  const [saved, setSaved] = useState({
    id: state?.tripId ?? null,
    title: state?.title ?? null,
    isShared: Boolean(state?.isShared),
  });

  // Without this, a late response would pull the user to /itinerary after they left.
  useEffect(() => () => itineraryAbortRef.current?.abort(), []);

  const handleRevokeShare = useCallback(
    async (deleteChat) => {
      if (!saved.id) return;
      try {
        await authApi.delete(`/api/trips/${saved.id}/share?deleteChat=${Boolean(deleteChat)}`);
        const next = { ...saved, isShared: false };
        setSaved(next);
        onTripSaved?.(next);
        toast.success('Public sharing turned off');
      } catch (err) {
        toast.error(errorMessage(err, 'Could not turn off sharing'));
      }
    },
    [authApi, saved, onTripSaved]
  );

  useEffect(() => {
    if (!state || !Array.isArray(state.locations) || state.locations.length === 0) {
      navigate('/plan', { replace: true });
    }
  }, [state, navigate]);

  // Auto-persist optimized snapshot so viewers get trip:updated immediately.
  // Runs once on mount; saved.id is stable (from navigation state).
  useEffect(() => {
    const tripId = state?.tripId;
    const locs = Array.isArray(state?.locations) ? state.locations : [];
    const mat = Array.isArray(state?.matrix) ? state.matrix : [];
    if (!state?.shouldAutoSave || !tripId || !locs.length || !mat.length) return;
    authApi
      .put(`/api/trips/${tripId}`, {
        snapshot: {
          locations: locs,
          totalDistanceKm: Number(state?.distance ?? 0),
          mode: state?.mode === 'oneway' ? 'oneway' : 'roundtrip',
          matrix: mat,
          durationMatrix: Array.isArray(state?.durationMatrix) ? state.durationMatrix : [],
          estimatedMatrix: Array.isArray(state?.estimatedMatrix) ? state.estimatedMatrix : null,
          routeGeometry: Array.isArray(state?.routeGeometry) ? state.routeGeometry : [],
          ...(Array.isArray(state?.itinerary) && state.itinerary.length ? { itinerary: state.itinerary, settings: state?.settings || {} } : {}),
        },
      })
      .catch((err) => {
        console.warn('[Result] auto-save optimized snapshot failed:', err);
        toast.error('Route was not saved. Press Update to save it.');
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // intentionally run once on mount

  const { locations, totalDistanceKm, mode, matrix, durationMatrix, estimatedMatrix, routeGeometry } = useMemo(
    () => ({
      locations: Array.isArray(state?.locations) ? state.locations : [],
      totalDistanceKm: Number(state?.distance ?? 0),
      mode: state?.mode === 'oneway' ? 'oneway' : 'roundtrip',
      matrix: Array.isArray(state?.matrix) ? state.matrix : [],
      durationMatrix: Array.isArray(state?.durationMatrix) ? state.durationMatrix : [],
      estimatedMatrix: Array.isArray(state?.estimatedMatrix) ? state.estimatedMatrix : null,
      routeGeometry: Array.isArray(state?.routeGeometry) ? state.routeGeometry : [],
    }),
    [state]
  );

  const pathWithDistances = useMemo(
    () => buildPathWithDistances(locations, matrix, totalDistanceKm, { mode, estimatedMatrix }),
    [locations, matrix, totalDistanceKm, mode, estimatedMatrix]
  );

  const totalDriveSeconds = useMemo(
    () => calcTotalDriveSeconds(locations, durationMatrix, mode),
    [durationMatrix, locations, mode]
  );

  const googleMapsUrl = useMemo(() => buildGoogleMapsUrl(locations, mode), [locations, mode]);

  useEffect(() => {
    if (visitStyle !== 'custom' || locations.length === 0) return;
    setCustomMinutesByStop((prev) => {
      let changed = false;
      const next = { ...prev };
      locations.forEach((loc) => {
        if (next[loc.originalIdx] == null) {
          next[loc.originalIdx] = 60;
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [visitStyle, locations]);

  if (locations.length === 0) return null;

  const handleRowClick = (i) => {
    const mapIndex = pathWithDistances[i].isReturn ? 0 : i;
    setSelectedIdx((prev) => (prev === mapIndex ? null : mapIndex));
  };

  const handleEditStops = () => {
    onRestoreStops?.(locations, saved);
    navigate('/plan');
  };

  const handleGenerateItinerary = async () => {
    let stayMinutes = VISIT_STYLES[visitStyle].minutes;
    let stayMinutesByStop;

    if (visitStyle === 'custom') {
      stayMinutesByStop = {};
      locations.forEach((loc) => {
        stayMinutesByStop[loc.originalIdx] = Number(customMinutesByStop[loc.originalIdx] ?? 60);
      });
      const values = Object.values(stayMinutesByStop);
      if (values.some((v) => !Number.isFinite(v) || v < 15 || v > MAX_STOP_MINUTES)) {
        setItineraryError('Custom stay duration must be between 15 minutes and 24 hours for each stop.');
        return;
      }
      stayMinutes = values[0] ?? 60;
    }

    if (!durationMatrix.length) {
      setItineraryError('Travel time data is missing. Re-run Optimize route first.');
      return;
    }

    const controller = new AbortController();
    itineraryAbortRef.current = controller;
    setItineraryLoading(true);
    setItineraryError('');
    try {
      const res = await axios.post(`${BASE_URL}/api/itinerary`, {
        optimizedRoute: locations,
        durationMatrix,
        estimatedMatrix,
        startTime,
        endTime,
        stayMinutes,
        mode,
        ...(stayMinutesByStop ? { stayMinutesByStop } : {}),
      }, { signal: controller.signal });

      const generated = res.data.itinerary || [];
      if (!generated.length) {
        setItineraryError('Could not build a schedule. Try again.');
        return;
      }

      setShowItineraryModal(false);

      navigate('/itinerary', {
        state: {
          itinerary: generated,
          locations,
          mode,
          durationMatrix,
          estimatedMatrix,
          matrix,
          routeGeometry,
          totalDistanceKm,
          settings: { startTime, endTime, visitStyle, customMinutesByStop, stayMinutes },
          tripId: saved.id,
          title: saved.title,
          isShared: saved.isShared,
          shouldAutoSave: true,
        },
      });
    } catch (err) {
      if (axios.isCancel(err)) return;
      console.error('Itinerary generation failed:', err.response?.data || err.message);
      setItineraryError(err.response?.data?.error || 'Failed to build schedule. Try again.');
    } finally {
      setItineraryLoading(false);
    }
  };

  return (
    <div className="page-shell">
      <AppBar
        left={(
          <>
            <Logo to="/plan" />
            <span className="nav-divider" aria-hidden="true" />
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleEditStops}>
              <ArrowLeft size={15} strokeWidth={1.75} />
              <span className="hide-mobile">Edit stops</span>
            </button>
          </>
        )}
        right={(
          <>
            {googleMapsUrl && (
              <a
                href={googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-ghost btn-sm"
                style={{ textDecoration: 'none' }}
                title="Open directions in Google Maps"
              >
                <ExternalLink size={14} strokeWidth={1.75} />
                <span className="hide-mobile">Maps</span>
              </a>
            )}
            <SaveShareButtons
              tripId={saved.id}
              defaultTitle={locations[0]?.name ? `${locations[0].name} trip` : 'Group trip plan'}
              onSaved={(next) => {
                setSaved(next);
                onTripSaved?.(next);
              }}
              onShared={(flag) => {
                setSaved((prev) => {
                  const next = { ...prev, isShared: flag };
                  onTripSaved?.(next);
                  return next;
                });
              }}
              getSnapshot={() => ({
                locations,
                totalDistanceKm,
                mode,
                matrix,
                durationMatrix,
                estimatedMatrix,
                routeGeometry,
                ...(Array.isArray(state?.itinerary) && state.itinerary.length ? { itinerary: state.itinerary } : {}),
                settings: { startTime, endTime, visitStyle, customMinutesByStop },
              })}
            />
          </>
        )}
      />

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
          collapsed={dockCollapsed}
          onToggleCollapse={() => setDockCollapsed((c) => !c)}
          reopenLabel="Route Summary"
        >
          {({ collapseButton }) => (
            <>
              <div className="dock-header">
                <div className="dock-header-row">
                  <h1 className="dock-title truncate">{saved.title || 'Optimized Route'}</h1>
                  {collapseButton}
                </div>
                <p className="dock-sub">
                  {mode === 'oneway' ? 'One-way shortest path' : 'Round-trip shortest loop'} · {locations.length} stops
                </p>
              </div>

              <div className="telemetry-grid">
                <StatTile label="Distance" value={`${totalDistanceKm.toFixed(2)} km`} />
                <StatTile label="Drive time" value={formatDriveMins(totalDriveSeconds)} />
                <StatTile label="Mode" value={mode === 'oneway' ? 'One-way' : 'Loop'} />
              </div>

              <div className="dock-scroll">
                <div
                  style={{
                    padding: '10px 16px',
                    borderBottom: '1px solid var(--border)',
                    fontSize: 12,
                    color: 'var(--muted)',
                  }}
                >
                  Select any stop to highlight it on the map
                </div>
                <RouteStops stops={pathWithDistances} selectedIdx={selectedIdx} onSelect={handleRowClick} />
              </div>

              <div className="dock-footer">
                <button
                  type="button"
                  className="btn btn-primary btn-lg btn-block"
                  onClick={() => {
                    setItineraryError('');
                    setShowItineraryModal(true);
                  }}
                >
                  <CalendarClock size={16} strokeWidth={1.5} /> Build day-by-day schedule
                </button>
              </div>
            </>
          )}
        </WorkspaceDock>
      </main>

      {showItineraryModal && (
        <Modal
          title="Build day-by-day schedule"
          description="Schedule stops in optimized route order using real road drive times."
          onClose={() => setShowItineraryModal(false)}
          busy={itineraryLoading}
          size="lg"
          actions={(
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowItineraryModal(false)}
                disabled={itineraryLoading}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleGenerateItinerary}
                disabled={itineraryLoading}
              >
                {itineraryLoading && <span className="spinner" />}
                {itineraryLoading ? 'Building schedule…' : 'Build schedule'}
              </button>
            </>
          )}
        >
          <div className="field-row-2">
            <label className="field">
              <span className="field-label">Day starts</span>
              <select
                className="select"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                disabled={itineraryLoading}
              >
                {TIME_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Day ends</span>
              <select
                className="select"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                disabled={itineraryLoading}
              >
                {TIME_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="field">
            <span className="field-label">Time per stop</span>
            <div className="visit-option-list">
              {Object.entries(VISIT_STYLES).map(([key, cfg]) => {
                const isSelected = visitStyle === key;
                return (
                  <button
                    key={key}
                    type="button"
                    className={`visit-option${isSelected ? ' is-selected' : ''}`}
                    onClick={() => setVisitStyle(key)}
                    disabled={itineraryLoading}
                    aria-pressed={isSelected}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span className="visit-radio" />
                      <span style={{ fontWeight: 600, fontSize: 13 }}>{cfg.label}</span>
                    </span>
                    <span className="num" style={{ fontSize: 12, color: 'var(--muted)' }}>
                      {cfg.sublabel}
                    </span>
                  </button>
                );
              })}
            </div>

            {visitStyle === 'custom' && (
              <div className="custom-stops-list">
                {locations.map((loc) => {
                  const value = customMinutesByStop[loc.originalIdx] ?? 60;
                  const hours = Math.floor(value / 60);
                  const mins = value % 60;
                  const setClamped = (h, m) => {
                    const total = Math.min(MAX_STOP_MINUTES, Math.max(15, h * 60 + m));
                    setCustomMinutesByStop((prev) => ({ ...prev, [loc.originalIdx]: total }));
                  };
                  return (
                    <div key={loc.originalIdx} className="custom-stop-card">
                      <div className="custom-stop-head">
                        <span className="truncate">{loc.name}</span>
                        <span className="num badge badge-accent">{hours}h {mins}m</span>
                      </div>
                      <div className="field-row-2">
                        <label className="field">
                          <span className="field-label">Hours</span>
                          <input
                            type="number"
                            min="0"
                            max="24"
                            className="input"
                            value={hours}
                            onChange={(e) => setClamped(Number(e.target.value) || 0, mins)}
                            disabled={itineraryLoading}
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Minutes</span>
                          <input
                            type="number"
                            min="0"
                            max="59"
                            className="input"
                            value={mins}
                            onChange={(e) => setClamped(hours, Number(e.target.value) || 0)}
                            disabled={itineraryLoading}
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {itineraryError && (
            <div role="alert" className="alert alert-danger">
              {itineraryError}
            </div>
          )}
        </Modal>
      )}

      <TripChat
        tripId={saved.id}
        isShared={saved.isShared}
        onRevokeShare={handleRevokeShare}
      />
    </div>
  );
};

export default Result;
