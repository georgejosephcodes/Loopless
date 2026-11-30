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

const SmartItinerary = () => {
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
        setSaved((prev) => ({ ...prev, isShared: false }));
        toast.success('Public sharing turned off');
      } catch (err) {
        toast.error(errorMessage(err, 'Could not turn off sharing'));
      }
    },
    [api, saved.id]
  );

  useEffect(() => {
    if (!state || !Array.isArray(state.itinerary) || state.itinerary.length === 0) {
      navigate('/plan', { replace: true });
    }
  }, [state, navigate]);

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
              defaultTitle={`${locations[0].name} trip`}
              onSaved={setSaved}
              onShared={(flag) => setSaved((prev) => ({ ...prev, isShared: flag }))}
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
