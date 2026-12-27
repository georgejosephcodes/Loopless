import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Eye, Compass, ExternalLink, X, MapPin, Route, CalendarClock } from 'lucide-react';
import RouteMap from '../components/Map';
import ItineraryView from '../components/ItineraryView';
import AppBar from '../components/AppBar';
import Logo from '../components/Logo';
import RouteStops from '../components/RouteStops';
import StatTile from '../components/StatTile';
import WorkspaceDock from '../components/WorkspaceDock';
import TripChat from '../components/TripChat';
import { BrokenLinkIllustration, LostCompassIllustration } from '../components/Illustrations';
import api from '../lib/api';
import { buildPathWithDistances, calcTotalDriveSeconds, formatDriveMins } from '../utils/route';
import { buildGoogleMapsUrl } from '../utils/mapsExport';

const STAGE_TABS = [
  { id: 'plan', label: 'Plan', icon: <MapPin size={13} strokeWidth={1.75} /> },
  { id: 'result', label: 'Optimized', icon: <Route size={13} strokeWidth={1.75} /> },
  { id: 'itinerary', label: 'Itinerary', icon: <CalendarClock size={13} strokeWidth={1.75} /> },
];

const SharedTrip = () => {
  const { token } = useParams();
  const [trip, setTrip] = useState(null);
  const [status, setStatus] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState('plan');
  const [selectedIdx, setSelectedIdx] = useState(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const prevCapsRef = useRef({ hasOptimized: false, hasItinerary: false });

  useEffect(() => {
    let cancelled = false;
    api
      .get(`/api/shared/${encodeURIComponent(token)}`)
      .then(({ data }) => {
        if (!cancelled) {
          const snap = data?.snapshot;
          const opt = Boolean(Array.isArray(snap?.matrix) && snap.matrix.length > 0);
          const itin = Boolean(Array.isArray(snap?.itinerary) && snap.itinerary.length > 0);
          prevCapsRef.current = { hasOptimized: opt, hasItinerary: itin };
          setView(itin ? 'itinerary' : opt ? 'result' : 'plan');
          setTrip(data);
          setStatus('ready');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setStatus(err.response?.status === 404 ? 'notfound' : 'error');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token, attempt]);

  const snapshot = trip?.snapshot;
  const locations = useMemo(() => snapshot?.locations ?? [], [snapshot]);
  const totalDistanceKm = Number(snapshot?.totalDistanceKm ?? 0);
  const hasOptimized = Array.isArray(snapshot?.matrix) && snapshot.matrix.length > 0;
  const hasItinerary = Array.isArray(snapshot?.itinerary) && snapshot.itinerary.length > 0;
  const mode = snapshot?.mode === 'oneway' ? 'oneway' : 'roundtrip';

  const effectiveView =
    view === 'itinerary' && hasItinerary
      ? 'itinerary'
      : view === 'result' && hasOptimized
        ? 'result'
        : view === 'plan'
          ? 'plan'
          : hasItinerary
            ? 'itinerary'
            : hasOptimized
              ? 'result'
              : 'plan';

  const planLocations = useMemo(() => {
    if (!locations.length) return [];
    const hasOriginal = locations.every((l) => typeof l.originalIdx === 'number' && Number.isFinite(l.originalIdx));
    return hasOriginal ? [...locations].sort((a, b) => a.originalIdx - b.originalIdx) : locations;
  }, [locations]);

  const activeLocations = effectiveView === 'plan' ? planLocations : locations;

  const stops = useMemo(() => {
    if (effectiveView === 'plan') {
      return buildPathWithDistances(planLocations, [], 0, { mode });
    }
    return buildPathWithDistances(locations, snapshot?.matrix ?? [], totalDistanceKm, {
      mode,
      estimatedMatrix: snapshot?.estimatedMatrix,
    });
  }, [effectiveView, planLocations, locations, snapshot, totalDistanceKm, mode]);

  const totalDriveSeconds = useMemo(
    () => (effectiveView === 'result' ? calcTotalDriveSeconds(locations, snapshot?.durationMatrix, mode) : 0),
    [effectiveView, locations, snapshot, mode]
  );

  const googleMapsUrl = useMemo(() => buildGoogleMapsUrl(activeLocations, mode), [activeLocations, mode]);

  const selectView = (nextView) => {
    setView(nextView);
    setSelectedIdx(null);
  };

  const isStageEnabled = (id) =>
    id === 'plan' || (id === 'result' && hasOptimized) || (id === 'itinerary' && hasItinerary);

  const renderViewSwitcher = (variant) => (
    <nav
      className={variant === 'appbar' ? 'appbar-nav' : 'shared-dock-nav'}
      aria-label="Trip stages"
    >
      {STAGE_TABS.map(({ id, label, icon }) => {
        const enabled = isStageEnabled(id);
        const active = effectiveView === id;
        return (
          <button
            key={id}
            type="button"
            className={variant === 'appbar' ? `nav-link${active ? ' is-active' : ''}` : `chip${active ? ' is-active' : ''}`}
            disabled={!enabled}
            aria-pressed={active}
            title={enabled ? `View ${label}` : 'Waiting for organizer to generate this stage'}
            onClick={() => selectView(id)}
          >
            {icon}
            <span>{label}</span>
          </button>
        );
      })}
    </nav>
  );

  const handleRowClick = (i) => {
    const mapIndex = stops[i].isReturn ? 0 : i;
    setSelectedIdx((prev) => (prev === mapIndex ? null : mapIndex));
  };

  const handleTripUpdated = useCallback((payload) => {
    const snap = payload?.snapshot;
    if (snap) {
      const opt = Boolean(Array.isArray(snap.matrix) && snap.matrix.length > 0);
      const itin = Boolean(Array.isArray(snap.itinerary) && snap.itinerary.length > 0);
      const prev = prevCapsRef.current;
      if (!prev.hasItinerary && itin) {
        setView('itinerary');
      } else if (!prev.hasOptimized && opt) {
        setView('result');
      } else if (!opt && !itin) {
        setView('plan');
      }
      prevCapsRef.current = { hasOptimized: opt, hasItinerary: itin };
    }
    setTrip((prev) => (prev ? { ...prev, ...payload } : prev));
    toast('Owner updated the trip', { id: 'live-trip-sync' });
  }, []);

  const handleShareRevoked = useCallback(() => {
    setStatus('notfound');
    toast.error('Sharing was turned off by the owner');
  }, []);

  return (
    <div className="page-shell">
      <AppBar
        left={(
          <>
            <Logo />
            <span className="badge badge-sky">
              <Eye size={12} strokeWidth={1.75} />
              <span className="hide-mobile">Read only</span>
            </span>
          </>
        )}
        center={status === 'ready' ? renderViewSwitcher('appbar') : null}
        right={(
          <>
            {status === 'ready' && googleMapsUrl && (
              <a
                href={googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary btn-sm"
                style={{ textDecoration: 'none' }}
              >
                <ExternalLink size={14} strokeWidth={1.75} />
                <span className="hide-mobile">Maps</span>
              </a>
            )}
            <Link to="/" className="btn btn-accent btn-sm" style={{ textDecoration: 'none' }}>
              <Compass size={15} strokeWidth={1.75} />
              <span className="hide-mobile">Plan your own</span>
            </Link>
          </>
        )}
      />

      {status === 'loading' && (
        <div className="page-center-state" style={{ color: 'var(--accent)' }} role="status" aria-label="Loading trip">
          <div className="spinner spinner-lg" />
        </div>
      )}

      {(status === 'notfound' || status === 'error') && (
        <div className="page-center-state">
          <div
            style={{
              maxWidth: 440,
              width: '100%',
              padding: '36px 24px',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
              background: 'var(--surface)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--r-lg)',
              boxShadow: 'var(--shadow-lg), var(--surface-highlight)',
            }}
          >
            {status === 'notfound' ? <BrokenLinkIllustration /> : <LostCompassIllustration />}
            <h1 style={{ fontSize: 19, fontWeight: 700, color: 'var(--text)' }}>
              {status === 'notfound' ? 'Oops — this route link is unplugged' : 'Oops — we lost the signal'}
            </h1>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', maxWidth: '36ch', lineHeight: 1.5 }}>
              {status === 'notfound'
                ? 'This share link is invalid or the owner turned off public sharing.'
                : 'Something went wrong loading this trip. Try again in a moment.'}
            </p>
            {status === 'error' && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setStatus('loading');
                  setAttempt((n) => n + 1);
                }}
              >
                Try again
              </button>
            )}
            <Link to="/" className="btn btn-accent" style={{ textDecoration: 'none', marginTop: 4 }}>
              <Compass size={15} strokeWidth={1.75} />
              Plan your own route
            </Link>
          </div>
        </div>
      )}

      {status === 'ready' && effectiveView === 'itinerary' && hasItinerary && (
        <ItineraryView
          itinerary={snapshot.itinerary}
          locations={locations}
          mode={mode}
          durationMatrix={snapshot.durationMatrix}
          routeGeometry={snapshot.routeGeometry}
          totalDistanceKm={totalDistanceKm}
          title={trip?.title || 'Shared trip'}
          subtitle={trip?.ownerName ? `Shared by ${trip.ownerName}` : 'Public read-only itinerary'}
          dockNav={renderViewSwitcher('dock')}
        />
      )}

      {status === 'ready' && effectiveView !== 'itinerary' && (
        <main className="workspace">
          <div className="workspace-map">
            <RouteMap
              locations={activeLocations}
              routePath={activeLocations}
              roadPath={effectiveView === 'result' ? snapshot.routeGeometry : []}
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
            reopenLabel={effectiveView === 'result' ? 'Route Summary' : 'Trip Plan'}
          >
            {({ collapseButton }) => (
              <>
                <div className="dock-header">
                  <div className="dock-header-row">
                    <h1 className="dock-title truncate">{trip?.title || 'Shared trip'}</h1>
                    {collapseButton}
                  </div>
                  <p className="dock-sub">
                    {trip?.ownerName ? `Shared by ${trip.ownerName}` : 'Public read-only route'}
                    {' · '}
                    {effectiveView === 'result'
                      ? `${mode === 'oneway' ? 'One-way shortest path' : 'Round-trip shortest loop'} · ${locations.length} stops`
                      : `${planLocations.length} stops · ${mode === 'oneway' ? 'One-way' : 'Round trip'}`}
                  </p>
                  {renderViewSwitcher('dock')}
                </div>

                <div className="telemetry-grid">
                  {effectiveView === 'result' ? (
                    <>
                      <StatTile label="Distance" value={`${totalDistanceKm.toFixed(2)} km`} />
                      <StatTile label="Drive time" value={formatDriveMins(totalDriveSeconds)} />
                      <StatTile label="Mode" value={mode === 'oneway' ? 'One-way' : 'Loop'} />
                    </>
                  ) : (
                    <>
                      <StatTile label="Stops" value={planLocations.length} color="var(--origin-ink)" />
                      <StatTile label="Distance" value="Draft" color="var(--accent-ink)" />
                      <StatTile label="Mode" value={mode === 'oneway' ? 'One-way' : 'Loop'} />
                    </>
                  )}
                </div>

                <div className="dock-scroll">
                  {activeLocations.length === 0 ? (
                    <div
                      style={{
                        padding: '24px 16px',
                        fontSize: 13,
                        color: 'var(--muted)',
                        textAlign: 'center',
                        lineHeight: 1.5,
                      }}
                    >
                      No stops added yet. The trip owner is still picking places — join the chat to suggest stops.
                    </div>
                  ) : (
                    <>
                      <div
                        style={{
                          padding: '10px 16px',
                          borderBottom: '1px solid var(--border)',
                          fontSize: 12,
                          color: 'var(--muted)',
                        }}
                      >
                        Select a stop to highlight on the map
                      </div>
                      <RouteStops stops={stops} selectedIdx={selectedIdx} onSelect={handleRowClick} />
                    </>
                  )}
                </div>
              </>
            )}
          </WorkspaceDock>
        </main>
      )}

      {status === 'ready' && (
        <TripChat
          shareToken={token}
          onTripUpdated={handleTripUpdated}
          onShareRevoked={handleShareRevoked}
        />
      )}
    </div>
  );
};

export default SharedTrip;
