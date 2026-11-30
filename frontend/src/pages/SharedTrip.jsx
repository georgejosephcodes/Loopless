import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Eye, Compass, ExternalLink, X } from 'lucide-react';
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
import { buildPathWithDistances } from '../utils/route';
import { buildGoogleMapsUrl } from '../utils/mapsExport';

const SharedTrip = () => {
  const { token } = useParams();
  const [trip, setTrip] = useState(null);
  const [status, setStatus] = useState('loading');
  const [selectedIdx, setSelectedIdx] = useState(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .get(`/api/shared/${encodeURIComponent(token)}`)
      .then(({ data }) => {
        if (!cancelled) {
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
  }, [token]);

  const snapshot = trip?.snapshot;
  const locations = useMemo(() => snapshot?.locations ?? [], [snapshot]);
  const totalDistanceKm = Number(snapshot?.totalDistanceKm ?? 0);
  const hasItinerary = Array.isArray(snapshot?.itinerary) && snapshot.itinerary.length > 0;
  const mode = snapshot?.mode === 'oneway' ? 'oneway' : 'roundtrip';

  const stops = useMemo(
    () =>
      buildPathWithDistances(locations, snapshot?.matrix ?? [], totalDistanceKm, {
        mode,
        estimatedMatrix: snapshot?.estimatedMatrix,
      }),
    [locations, snapshot, totalDistanceKm, mode]
  );

  const googleMapsUrl = useMemo(() => buildGoogleMapsUrl(locations, mode), [locations, mode]);

  const handleRowClick = (i) => {
    const mapIndex = stops[i].isReturn ? 0 : i;
    setSelectedIdx((prev) => (prev === mapIndex ? null : mapIndex));
  };

  const handleTripUpdated = useCallback((payload) => {
    setTrip((prev) => (prev ? { ...prev, ...payload } : prev));
    toast('Owner updated the route');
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
              <Eye size={12} strokeWidth={1.75} /> Read only
            </span>
          </>
        )}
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
            <Link to="/" className="btn btn-accent" style={{ textDecoration: 'none', marginTop: 4 }}>
              <Compass size={15} strokeWidth={1.75} />
              Plan your own route
            </Link>
          </div>
        </div>
      )}

      {status === 'ready' && hasItinerary && (
        <ItineraryView
          itinerary={snapshot.itinerary}
          locations={locations}
          mode={mode}
          durationMatrix={snapshot.durationMatrix}
          routeGeometry={snapshot.routeGeometry}
          totalDistanceKm={totalDistanceKm}
          title={trip?.title || 'Shared trip'}
          subtitle={trip?.ownerName ? `Shared by ${trip.ownerName}` : 'Public read-only itinerary'}
        />
      )}

      {status === 'ready' && !hasItinerary && (
        <main className="workspace">
          <div className="workspace-map">
            <RouteMap
              locations={locations}
              routePath={locations}
              roadPath={snapshot.routeGeometry}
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
            reopenLabel="Trip Route"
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
                  </p>
                </div>

                <div className="telemetry-grid">
                  <StatTile label="Stops" value={locations.length} color="var(--origin-ink)" />
                  <StatTile label="Distance" value={`${totalDistanceKm.toFixed(2)} km`} color="var(--accent-ink)" />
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
                    Select a stop to highlight on the map
                  </div>
                  <RouteStops stops={stops} selectedIdx={selectedIdx} onSelect={handleRowClick} />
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
