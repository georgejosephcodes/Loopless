import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Radar } from 'lucide-react';
import BucketList from '../components/BucketList';
import Map from '../components/Map';
import AppBar from '../components/AppBar';
import Logo from '../components/Logo';
import WorkspaceDock from '../components/WorkspaceDock';
import SaveShareButtons from '../components/SaveShareButtons';
import TripChat from '../components/TripChat';
import { AIChooserModal, NaturalPlanModal, AutofillModal } from '../components/modals/AIModals';
import { streamAIPlan } from '../lib/aiPlanStream';
import { useApi, errorMessage } from '../lib/api';

const RADIUS_OPTIONS = [0, 5, 10, 25, 50, 100];
const BASE_URL = import.meta.env.VITE_API_URL || '';

function isSamePlace(a, b) {
  const latDiff = Math.abs(Number(a.lat) - Number(b.lat));
  const lngDiff = Math.abs(Number(a.lng) - Number(b.lng));
  if (latDiff < 0.0001 && lngDiff < 0.0001) return true;
  const nameA = String(a.name || '').split(',')[0].trim().toLowerCase();
  const nameB = String(b.name || '').split(',')[0].trim().toLowerCase();
  return Boolean(nameA && nameA === nameB && latDiff < 0.005 && lngDiff < 0.005);
}

const Planner = ({ bucketList, setBucketList, activeTrip, setActiveTrip }) => {
  const authApi = useApi();
  const [loading, setLoading] = useState(false);
  const [userLocation, setUserLocation] = useState(null);
  const [locating, setLocating] = useState(false);
  const [radiusKm, setRadiusKm] = useState(0);
  const [selectedStopIdx, setSelectedStopIdx] = useState(null);
  const [focusPlace, setFocusPlace] = useState(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [routeMode, setRouteMode] = useState('roundtrip');

  // AI Modals state
  const [showAIChooser, setShowAIChooser] = useState(false);
  const [showAIModal, setShowAIModal] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiRadius, setAiRadius] = useState(25);
  const [aiMaxStops, setAiMaxStops] = useState(5);
  const [aiCategory, setAiCategory] = useState('Mixed');

  // Natural Language SSE Plan state
  const [showNLModal, setShowNLModal] = useState(false);
  const [nlPrompt, setNlPrompt] = useState('');
  const [nlLoading, setNlLoading] = useState(false);
  const [nlError, setNlError] = useState('');
  const [nlSteps, setNlSteps] = useState({});
  const [nlPreview, setNlPreview] = useState(null);
  const nlAbortRef = useRef(null);
  const optimizeAbortRef = useRef(null);

  const navigate = useNavigate();
  const location = useLocation();

  const draftKey = useMemo(
    () =>
      JSON.stringify({
        id: activeTrip?.id || null,
        mode: routeMode,
        stops: bucketList.map((l) => [l.name || 'Unknown', Number(l.lat), Number(l.lng)]),
      }),
    [activeTrip?.id, routeMode, bucketList]
  );
  const lastSyncedKeyRef = useRef(draftKey);
  const pendingSyncRef = useRef(null);

  const buildDraftSnapshot = useCallback(
    () => ({
      locations: bucketList.map((loc, idx) => ({
        name: loc.name || 'Unknown',
        lat: Number(loc.lat),
        lng: Number(loc.lng),
        id: loc.id,
        reason: loc.description || loc.reason,
        originalIdx: idx,
      })),
      totalDistanceKm: 0,
      mode: routeMode,
      matrix: [],
      durationMatrix: [],
      estimatedMatrix: [],
      routeGeometry: [],
    }),
    [bucketList, routeMode]
  );

  useEffect(() => {
    if (!activeTrip?.id) {
      lastSyncedKeyRef.current = draftKey;
      return undefined;
    }
    pendingSyncRef.current = null;
    if (draftKey === lastSyncedKeyRef.current) return undefined;

    const sync = async () => {
      pendingSyncRef.current = null;
      try {
        await authApi.put(`/api/trips/${activeTrip.id}`, { snapshot: buildDraftSnapshot() });
        lastSyncedKeyRef.current = draftKey;
      } catch (err) {
        console.error('Live trip sync failed:', err.response?.data || err.message);
        toast.error('Your latest changes were not saved. Press Update to try again.', { id: 'draft-sync' });
      }
    };
    pendingSyncRef.current = sync;
    const timer = window.setTimeout(sync, 450);

    return () => window.clearTimeout(timer);
  }, [activeTrip?.id, draftKey, authApi, buildDraftSnapshot]);

  const handleRevokeShare = useCallback(
    async (deleteChat) => {
      if (!activeTrip?.id) return;
      try {
        await authApi.delete(`/api/trips/${activeTrip.id}/share?deleteChat=${Boolean(deleteChat)}`);
        setActiveTrip((prev) => ({ ...prev, isShared: false }));
        toast.success('Public sharing turned off');
      } catch (err) {
        toast.error(errorMessage(err, 'Could not turn off sharing'));
      }
    },
    [authApi, activeTrip?.id, setActiveTrip]
  );

  useEffect(
    () => () => {
      nlAbortRef.current?.abort();
      optimizeAbortRef.current?.abort();
      // Save an edit that was still waiting for the delay when the user left.
      pendingSyncRef.current?.();
      // Undo after leaving could put these stops into another trip.
      toast.dismiss('undo-clear');
    },
    []
  );

  useEffect(() => {
    const incomingPrompt = location.state?.initialPrompt;
    if (incomingPrompt && typeof incomingPrompt === 'string') {
      setNlPrompt(incomingPrompt);
      setNlError('');
      setNlSteps({});
      setNlPreview(null);
      setShowNLModal(true);
      navigate('/plan', { replace: true, state: {} });
    }
  }, [location.state, navigate]);

  const handleAddLocation = (place) => {
    if (bucketList.length >= 15) {
      toast.error('Stop list is full');
      return;
    }
    if (bucketList.some((loc) => isSamePlace(loc, place))) {
      toast.error('This stop is already in your route');
      return;
    }
    setBucketList((prev) => [...prev, { ...place, id: crypto.randomUUID() }]);
    setSelectedStopIdx(null);
  };

  const handleRemoveLocation = (id) => {
    setBucketList((prev) => prev.filter((l) => l.id !== id));
    setSelectedStopIdx(null);
  };

  const handleClearAll = () => {
    const removed = bucketList;
    setBucketList([]);
    setSelectedStopIdx(null);
    toast(
      (t) => (
        <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          Removed {removed.length} {removed.length === 1 ? 'stop' : 'stops'}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              // Keep stops added since the clear.
              setBucketList((current) => [...removed, ...current].slice(0, 15));
              toast.dismiss(t.id);
            }}
          >
            Undo
          </button>
        </span>
      ),
      { id: 'undo-clear', duration: 6000 }
    );
  };

  const handleDetectLocation = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is not supported by your browser');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocating(false);
      },
      (err) => {
        console.error(err);
        toast.error('Could not detect your location. Check browser permissions.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const optimizeStops = async (stopsToOptimize) => {
    if (stopsToOptimize.length < 2 || loading) return;
    const controller = new AbortController();
    optimizeAbortRef.current = controller;
    setLoading(true);
    try {
      const cleanLocations = stopsToOptimize.map((loc, index) => ({
        lat: Number(loc.lat),
        lng: Number(loc.lng),
        name: loc.name || 'Unknown',
        originalIdx: index,
      }));
      const res = await axios.post(`${BASE_URL}/api/optimize`, {
        locations: cleanLocations,
        mode: routeMode,
        ...(routeMode === 'oneway' ? { startIdx: 0, endIdx: cleanLocations.length - 1 } : {}),
      }, { signal: controller.signal });
      // The result page saves the full route. A late draft save would overwrite it.
      pendingSyncRef.current = null;
      navigate('/result', {
        state: {
          locations: res.data.path,
          distance: res.data.distance,
          mode: res.data.mode,
          matrix: res.data.matrix,
          durationMatrix: res.data.durationMatrix,
          estimatedMatrix: res.data.estimatedMatrix,
          routeGeometry: res.data.routeGeometry,
          tripId: activeTrip?.id ?? null,
          title: activeTrip?.title ?? null,
          isShared: Boolean(activeTrip?.isShared),
          shouldAutoSave: true,
        },
      });
    } catch (err) {
      if (axios.isCancel(err)) return;
      console.error('Optimization error:', err.response?.data || err.message);
      toast.error(err.response?.data?.error || 'Could not optimize the route. Try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleOptimize = () => optimizeStops(bucketList);

  const handleAIAutofill = async () => {
    if (bucketList.length === 0) {
      toast.error('Add your first stop before searching nearby places');
      return;
    }
    const firstPlace = bucketList[0];
    setAiLoading(true);
    try {
      const remainingSlots = Math.min(aiMaxStops, 15 - bucketList.length);
      if (remainingSlots <= 0) {
        toast.error('Stop list is full');
        return;
      }
      const res = await axios.post(`${BASE_URL}/api/ai-autofill`, {
        startPlace: firstPlace.name,
        lat: firstPlace.lat,
        lng: firstPlace.lng,
        radiusKm: aiRadius,
        maxStops: remainingSlots,
        category: aiCategory,
      });
      const aiPlaces = res.data.places || [];
      if (!aiPlaces.length) {
        toast.error('No matching places found');
        return;
      }
      const existingLocations = [...bucketList];
      const newPlacesToAdd = [];
      aiPlaces.forEach((place) => {
        const isDuplicate =
          existingLocations.some((loc) => isSamePlace(loc, place)) ||
          newPlacesToAdd.some((loc) => isSamePlace(loc, place));
        if (!isDuplicate) {
          newPlacesToAdd.push({ ...place, id: crypto.randomUUID() });
        }
      });
      if (newPlacesToAdd.length === 0) {
        toast.error('All suggested stops are already in your route');
        return;
      }
      setBucketList((prev) => [...prev, ...newPlacesToAdd]);
      toast.success(`Added ${newPlacesToAdd.length} verified stops`);
      setShowAIModal(false);
    } catch (err) {
      console.error('AI Autofill failed:', err.response?.data || err.message);
      toast.error(err.response?.data?.error || 'Could not add nearby places');
    } finally {
      setAiLoading(false);
    }
  };

  const openNLModal = () => {
    setNlError('');
    setNlSteps({});
    setNlPreview(null);
    setShowNLModal(true);
  };

  const NEAR_ME_RE = /\b(near me|around me|nearby|my location|current location)\b/i;

  const requestCurrentPosition = () =>
    new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('Geolocation is not supported by your browser.'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => reject(new Error('Allow location access or include a city name (e.g., "cafes in Kochi").')),
        { enableHighAccuracy: true, timeout: 10000 }
      );
    });

  const handleGenerateNLPlan = async () => {
    if (!nlPrompt.trim()) {
      setNlError('Describe the trip you want to plan.');
      return;
    }
    if (bucketList.length >= 15) {
      setNlError('Your stop list is already at the 15-stop limit.');
      return;
    }

    nlAbortRef.current?.abort();
    const controller = new AbortController();
    nlAbortRef.current = controller;

    setNlLoading(true);
    setNlError('');
    setNlSteps({});
    setNlPreview(null);

    try {
      let resolvedLocation = userLocation;
      if (!resolvedLocation && NEAR_ME_RE.test(nlPrompt)) {
        resolvedLocation = await requestCurrentPosition();
        if (controller.signal.aborted) return;
        setUserLocation(resolvedLocation);
      }

      const result = await streamAIPlan(nlPrompt.trim(), {
        signal: controller.signal,
        userLocation: resolvedLocation ?? null,
        onStep: (evt) => {
          setNlSteps((prev) => ({
            ...prev,
            [evt.step]: evt,
          }));
        },
      });

      const places = result?.places || [];
      if (!places.length) {
        setNlSteps({});
        setNlError('No verified stops were found. Try naming a city or widening the radius.');
        return;
      }

      setNlPreview(result);
    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error('Natural language plan failed:', err);
      setNlSteps({});
      setNlError(err.message || 'Could not generate stops. Try again.');
    } finally {
      setNlLoading(false);
    }
  };

  const mergePreviewPlaces = (places) => {
    const remainingSlots = 15 - bucketList.length;
    const existingLocations = [...bucketList];
    const newPlacesToAdd = [];

    for (const place of places) {
      if (newPlacesToAdd.length >= remainingSlots) break;
      const isDuplicate =
        existingLocations.some((loc) => isSamePlace(loc, place)) ||
        newPlacesToAdd.some((loc) => isSamePlace(loc, place));
      if (!isDuplicate) {
        newPlacesToAdd.push({ ...place, id: crypto.randomUUID() });
      }
    }
    return newPlacesToAdd;
  };

  const handleApplyNLStops = () => {
    if (!nlPreview?.places?.length) return;
    const added = mergePreviewPlaces(nlPreview.places);
    if (!added.length) {
      setNlError('All suggested stops are already in your route.');
      return;
    }
    setBucketList((prev) => [...prev, ...added]);
    toast.success(`Added ${added.length} stops to your trip`);
    setShowNLModal(false);
    setNlPrompt('');
    setNlPreview(null);
    setNlSteps({});
  };

  const canDirectViewNL =
    bucketList.length === 0 &&
    routeMode === 'roundtrip' &&
    nlPreview?.distance != null &&
    Array.isArray(nlPreview?.distanceMatrix) &&
    nlPreview.distanceMatrix.length > 0;

  const handleApplyAndOptimize = async () => {
    if (!nlPreview?.places?.length) return;
    const added = mergePreviewPlaces(nlPreview.places);
    const nextList = [...bucketList, ...added];
    const useAgentRoute = canDirectViewNL && added.length >= 2;
    const previewSnapshot = nlPreview;

    setBucketList(nextList);
    setShowNLModal(false);
    setNlPrompt('');
    setNlPreview(null);
    setNlSteps({});

    if (useAgentRoute) {
      pendingSyncRef.current = null;
      navigate('/result', {
        state: {
          locations: added,
          distance: previewSnapshot.distance,
          mode: 'roundtrip',
          matrix: previewSnapshot.distanceMatrix,
          durationMatrix: previewSnapshot.durationMatrix || [],
          estimatedMatrix: previewSnapshot.estimatedMatrix || null,
          routeGeometry: previewSnapshot.routeGeometry || [],
          tripId: activeTrip?.id ?? null,
          title: activeTrip?.title ?? null,
          isShared: Boolean(activeTrip?.isShared),
          shouldAutoSave: true,
        },
      });
      return;
    }

    if (nextList.length >= 2) {
      await optimizeStops(nextList);
    }
  };

  const radiusHud = userLocation ? (
    <div className="radius-rail" role="group" aria-label="Focus radius">
      <div className="radius-rail-head">
        <Radar size={10} strokeWidth={2} aria-hidden="true" />
        <span>Radius</span>
      </div>
      {RADIUS_OPTIONS.map((r) => (
        <button
          key={r}
          type="button"
          className={`radius-rail-btn num${radiusKm === r ? ' is-active' : ''}`}
          onClick={() => setRadiusKm(r)}
          aria-pressed={radiusKm === r}
          title={r === 0 ? 'Turn focus radius off' : `Set ${r} km focus radius`}
        >
          {r === 0 ? 'Off' : `${r}km`}
        </button>
      ))}
    </div>
  ) : null;

  return (
    <div className="page-shell">
      <AppBar
        left={(
          <>
            <Logo to="/plan" />
            <span className="nav-divider" aria-hidden="true" />
            <nav className="appbar-nav" aria-label="Primary">
              <Link to="/" className="nav-link">Home</Link>
              <Link to="/plan" className="nav-link is-active">Planner</Link>
              <Link to="/trips" className="nav-link">My trips</Link>
            </nav>
          </>
        )}
        right={(
          <SaveShareButtons
            tripId={activeTrip?.id}
            defaultTitle={bucketList[0]?.name ? `${bucketList[0].name} trip` : 'Group trip plan'}
            onSaved={(next) => {
              lastSyncedKeyRef.current = JSON.stringify({
                id: next.id || null,
                mode: routeMode,
                stops: bucketList.map((l) => [l.name || 'Unknown', Number(l.lat), Number(l.lng)]),
              });
              setActiveTrip(next);
            }}
            onShared={(flag) => setActiveTrip((prev) => ({ ...prev, isShared: flag }))}
            getSnapshot={buildDraftSnapshot}
          />
        )}
      />

      <main className="workspace">
        <div className="workspace-map">
          <Map
            locations={bucketList}
            selectedIndex={selectedStopIdx}
            onSelectStop={(idx) => setSelectedStopIdx((prev) => (prev === idx ? null : idx))}
            onAddPlace={handleAddLocation}
            focusPlace={focusPlace}
            userLocation={userLocation}
            radiusKm={radiusKm}
            showPreviewLine
            mode={routeMode}
            dockCollapsed={dockCollapsed}
            onLocate={handleDetectLocation}
            locating={locating}
            radiusHud={radiusHud}
          />
        </div>

        <WorkspaceDock
          collapsed={dockCollapsed}
          onToggleCollapse={() => setDockCollapsed((c) => !c)}
          reopenLabel="Trip Planner"
        >
          {({ collapseButton, setSnap }) => (
            <BucketList
              list={bucketList}
              selectedIdx={selectedStopIdx}
              onSelectStop={(idx) => setSelectedStopIdx((prev) => (prev === idx ? null : idx))}
              loading={loading}
              locating={locating}
              onAddLocation={handleAddLocation}
              onShowOnMap={(place) => {
                setSelectedStopIdx(null);
                setFocusPlace(place);
                setSnap((snap) => (snap === 'full' ? 'half' : snap));
              }}
              onRemove={handleRemoveLocation}
              onClearAll={handleClearAll}
              onOptimize={handleOptimize}
              onReorder={(newList) => {
                setBucketList(newList);
                setSelectedStopIdx(null);
              }}
              onSuggestStops={() => setShowAIChooser(true)}
              onDescribeTrip={openNLModal}
              onAutofillNearby={() => {
                if (bucketList.length === 0) {
                  toast.error('Add your first stop before searching nearby places');
                  return;
                }
                setShowAIModal(true);
              }}
              onDetectLocation={handleDetectLocation}
              mode={routeMode}
              setMode={setRouteMode}
              collapseButton={collapseButton}
            />
          )}
        </WorkspaceDock>

        {loading && (
          <div className="solver-overlay" role="status" aria-live="polite">
            <div className="solver-card">
              <span className="spinner spinner-lg" style={{ color: 'var(--accent)' }} />
              <strong>Solving shortest road route…</strong>
              <small>Computing OpenRouteService road matrix &amp; C++ Held-Karp TSP order</small>
            </div>
          </div>
        )}
      </main>

      {showAIChooser && (
        <AIChooserModal
          hasAnchor={bucketList.length > 0}
          onClose={() => setShowAIChooser(false)}
          onAutofill={() => {
            setShowAIChooser(false);
            if (bucketList.length === 0) {
              toast.error('Add a starting stop first, or describe a trip instead');
              return;
            }
            setShowAIModal(true);
          }}
          onNaturalPlan={() => {
            setShowAIChooser(false);
            openNLModal();
          }}
        />
      )}

      {showNLModal && (
        <NaturalPlanModal
          prompt={nlPrompt}
          setPrompt={(next) => {
            setNlPrompt(next);
            if (nlError) setNlError('');
            if (!nlLoading && Object.keys(nlSteps).length > 0) setNlSteps({});
          }}
          loading={nlLoading}
          error={nlError}
          stepsState={nlSteps}
          previewResult={nlPreview}
          canDirectView={canDirectViewNL}
          onGenerate={handleGenerateNLPlan}
          onApplyStops={handleApplyNLStops}
          onApplyAndOptimize={handleApplyAndOptimize}
          onResetPreview={() => {
            setNlPreview(null);
            setNlSteps({});
            setNlError('');
          }}
          onClose={() => {
            nlAbortRef.current?.abort();
            setNlLoading(false);
            setNlSteps({});
            setNlError('');
            setShowNLModal(false);
          }}
          onBack={() => {
            setShowNLModal(false);
            setShowAIChooser(true);
          }}
        />
      )}

      {showAIModal && (
        <AutofillModal
          anchorName={bucketList[0]?.name}
          radius={aiRadius}
          setRadius={setAiRadius}
          maxStops={aiMaxStops}
          setMaxStops={setAiMaxStops}
          maxAvailable={15 - bucketList.length}
          category={aiCategory}
          setCategory={setAiCategory}
          loading={aiLoading}
          onGenerate={handleAIAutofill}
          onClose={() => setShowAIModal(false)}
          onBack={() => {
            setShowAIModal(false);
            setShowAIChooser(true);
          }}
        />
      )}

      <TripChat
        tripId={activeTrip?.id}
        isShared={activeTrip?.isShared}
        hasRadius={Boolean(userLocation)}
        onRevokeShare={handleRevokeShare}
      />
    </div>
  );
};

export default Planner;
