import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import ItineraryView from '../components/ItineraryView';
import AppBar from '../components/AppBar';
import Logo from '../components/Logo';
import SaveShareButtons from '../components/SaveShareButtons';
import TripChat from '../components/TripChat';
import { useApi, errorMessage } from '../lib/api';
import { buildGoogleMapsUrl } from '../utils/mapsExport';

const SmartItinerary = ({ onTripSaved }) => {
  const { state } = useLocation();
  const navigate = useNavigate();
  const api = useApi();

  const [saved, setSaved] = useState({
    id: state?.tripId ?? null,
    title: state?.title ?? null,
    isShared: Boolean(state?.isShared),
  });

  const handleRevokeShare = useCallback(
    async (deleteChat) => {
      if (!saved.id) return;
      try {
        await api.delete(`/api/trips/${saved.id}/share?deleteChat=${Boolean(deleteChat)}`);
        const next = { ...saved, isShared: false };
        setSaved(next);
        onTripSaved?.(next);
        toast.success('Public sharing turned off');
      } catch (err) {
        toast.error(errorMessage(err, 'Could not turn off sharing'));
      }
    },
    [api, saved, onTripSaved]
  );

  useEffect(() => {
    if (!state || !Array.isArray(state.itinerary) || state.itinerary.length === 0) {
      navigate('/plan', { replace: true });
    }
  }, [state, navigate]);

  // Auto-persist generated itinerary so joined viewers receive trip:updated live.
  useEffect(() => {
    const tripId = state?.tripId;
    const locs = Array.isArray(state?.locations) ? state.locations : [];
    const itin = Array.isArray(state?.itinerary) ? state.itinerary : [];
    if (!state?.shouldAutoSave || !tripId || !locs.length || !itin.length) return;
    api
      .put(`/api/trips/${tripId}`, {
        snapshot: {
          locations: locs,
          totalDistanceKm: Number(state?.totalDistanceKm ?? 0),
          mode: state?.mode === 'oneway' ? 'oneway' : 'roundtrip',
          matrix: Array.isArray(state?.matrix) ? state.matrix : [],
          durationMatrix: Array.isArray(state?.durationMatrix) ? state.durationMatrix : [],
          estimatedMatrix: Array.isArray(state?.estimatedMatrix) ? state.estimatedMatrix : null,
          routeGeometry: Array.isArray(state?.routeGeometry) ? state.routeGeometry : [],
          itinerary: itin,
          settings: state?.settings || {},
        },
      })
      .catch((err) => {
        console.warn('[SmartItinerary] auto-save snapshot failed:', err);
        toast.error('Schedule was not saved. Press Update to save it.');
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const {
    itinerary = [],
    locations = [],
    mode = 'roundtrip',
    durationMatrix = [],
    estimatedMatrix = null,
    matrix = [],
    routeGeometry = [],
    totalDistanceKm = 0,
    settings = {},
  } = state || {};

  const googleMapsUrl = useMemo(() => buildGoogleMapsUrl(locations, mode), [locations, mode]);

  const handleBackToRoute = () => {
    navigate('/result', {
      state: {
        locations,
        distance: totalDistanceKm,
        mode,
        matrix,
        durationMatrix,
        estimatedMatrix,
        routeGeometry,
        itinerary,
        settings,
        tripId: saved.id,
        title: saved.title,
        isShared: saved.isShared,
      },
    });
  };

  if (locations.length === 0 || itinerary.length === 0) return null;

  return (
    <div className="page-shell">
      <AppBar
        left={(
          <>
            <Logo to="/plan" />
            <span className="nav-divider" aria-hidden="true" />
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleBackToRoute}>
              <ArrowLeft size={15} strokeWidth={1.75} />
              <span className="hide-mobile">Back to route</span>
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
                itinerary,
                settings,
              })}
            />
          </>
        )}
      />

      <ItineraryView
        itinerary={itinerary}
        locations={locations}
        mode={mode}
        durationMatrix={durationMatrix}
        routeGeometry={routeGeometry}
        totalDistanceKm={totalDistanceKm}
        title={saved.title || 'Day-by-Day Schedule'}
        subtitle={mode === 'oneway' ? 'One-way itinerary' : 'Round-trip itinerary'}
      />

      <TripChat
        tripId={saved.id}
        isShared={saved.isShared}
        onRevokeShare={handleRevokeShare}
      />
    </div>
  );
};

export default SmartItinerary;
