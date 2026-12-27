import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Plus, Minus, Maximize2, Locate, Moon, Sun } from 'lucide-react';
import { pinFor } from '../constants/pins';
import './Map.css';

const THEME_KEY = 'loopless-map-theme';
const THEMES = {
  dark: {
    styleUrl: 'https://tiles.openfreemap.org/styles/dark',
    background: '#0D0D0D',
    routeCasing: '#0D0D0D',
    preview: '#8B8B96',
    radius: '#00FF85',
    poiText: '#A6A6B0',
    poiIcon: [166, 166, 176],
    paint: {},
  },
  light: {
    styleUrl: 'https://tiles.openfreemap.org/styles/positron',
    background: '#EAF0F8',
    routeCasing: '#FFFFFF',
    preview: '#5B6B82',
    radius: '#00A859',
    poiText: '#4A5A70',
    poiIcon: [91, 107, 130],
    // Bluish-white colors over the provider's gray ones, by layer id.
    paint: {
      background: { 'background-color': '#EAF0F8' },
      park: { 'fill-color': '#DBEBE3' },
      water: { 'fill-color': '#B4D2F0' },
      waterway: { 'line-color': '#B4D2F0' },
      landuse_residential: { 'fill-color': '#E4EBF5' },
      landcover_wood: { 'fill-color': '#D8E8E0' },
      building: { 'fill-color': '#DCE4EF', 'fill-outline-color': '#CBD6E5' },
      road_area_pier: { 'fill-color': '#EAF0F8' },
      road_pier: { 'line-color': '#EAF0F8' },
      highway_path: { 'line-color': '#F7FAFD' },
      highway_minor: { 'line-color': '#FFFFFF' },
      highway_major_casing: { 'line-color': '#C6D2E2' },
      highway_major_subtle: { 'line-color': '#CFD9E7' },
      highway_motorway_casing: { 'line-color': '#C6D2E2' },
      highway_motorway_subtle: { 'line-color': '#CFD9E7' },
      highway_motorway_bridge_casing: { 'line-color': '#C6D2E2' },
      tunnel_motorway_casing: { 'line-color': '#C6D2E2' },
    },
  },
};

const CONTAINER_STYLE = { width: '100%', height: '100%' };
const DEFAULT_CENTER = [78.9629, 20.5937];
// Wider than India on the west, so the open dock does not cover Gujarat.
const INDIA_SW = [54, 2];
const INDIA_NE = [104, 40];
const MAX_ZOOM = 18;
const NO_POINTS = [];

const ROUTE_COLOR = '#1E90FF';
const USER_COLOR = '#1E90FF';
const ROUTE_DRAW_MS = 520;

const EMPTY_DATA = { type: 'FeatureCollection', features: [] };
const ROUND_LINE = { 'line-cap': 'round', 'line-join': 'round' };

const overlayLayers = (theme) => [
  { id: 'radius-fill', type: 'fill', source: 'radius', paint: { 'fill-color': theme.radius, 'fill-opacity': 0.08 } },
  { id: 'radius-line', type: 'line', source: 'radius', paint: { 'line-color': theme.radius, 'line-width': 2, 'line-dasharray': [3, 2] } },
  { id: 'preview', type: 'line', source: 'preview', paint: { 'line-color': theme.preview, 'line-width': 2.5, 'line-opacity': 0.72, 'line-dasharray': [2.4, 2.4] } },
  { id: 'route-casing', type: 'line', source: 'route', layout: ROUND_LINE, paint: { 'line-color': theme.routeCasing, 'line-width': 7, 'line-opacity': 0.92 } },
  { id: 'route', type: 'line', source: 'route', layout: ROUND_LINE, paint: { 'line-color': ROUTE_COLOR, 'line-width': 4 } },
  { id: 'user', type: 'circle', source: 'user', paint: { 'circle-radius': 7, 'circle-color': USER_COLOR, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2.5 } },
];

// Map place types to sprite icon names where the two differ.
const POI_ICON_ALIASES = {
  atm: 'bank',
  bicycle_parking: 'bicycle',
  christian: 'religious_christian',
  ferry_terminal: 'ferry',
  muslim: 'religious_muslim',
  office: 'suitcase',
  sports_centre: 'pitch',
  swimming_pool: 'swimming',
};

const poiLayer = (themeName) => ({
  id: 'poi',
  type: 'symbol',
  source: 'openmaptiles',
  'source-layer': 'poi',
  minzoom: 14,
  filter: ['has', 'name'],
  layout: {
    'icon-image': ['concat', `poi:${themeName}:`, ['get', 'subclass'], ':', ['get', 'class']],
    'symbol-sort-key': ['get', 'rank'],
    'text-field': ['coalesce', ['get', 'name_en'], ['get', 'name']],
    'text-font': ['Noto Sans Regular'],
    'text-size': 11,
    'text-max-width': 9,
    'text-anchor': 'top',
    'text-offset': [0, 0.8],
    'text-optional': true,
    'text-padding': 1,
    'icon-padding': 1,
  },
  paint: {
    'text-color': THEMES[themeName].poiText,
    'text-halo-color': THEMES[themeName].background,
    'text-halo-width': 1.2,
  },
});

function drawPoiDot(color) {
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.arc(8, 8, 6, 0, 2 * Math.PI);
  ctx.fillStyle = `rgb(${color.join(',')})`;
  ctx.fill();
  return ctx.getImageData(0, 0, 16, 16);
}

// Sprite icons are bright badges: a dark symbol on white, or a white symbol on blue. Keep only the symbol, in one color.
function toPlainSymbol({ width, height, data }, color) {
  const edge = (Math.floor(height / 2) * width + 1) * 4;
  const onBlue = data[edge + 3] > 200 && data[edge + 2] - data[edge] > 100;
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const darkest = Math.min(data[i], data[i + 1], data[i + 2]);
    const coverage = (onBlue ? darkest - 120 : 180 - darkest) / 80;
    out.set([...color, Math.min(1, Math.max(0, coverage)) * data[i + 3]], i);
  }
  return { width, height, data: out };
}

function addPoiImage(map, id) {
  const [prefix, themeName, ...types] = id.split(':');
  if (prefix !== 'poi') return;
  const color = THEMES[themeName].poiIcon;
  const icon = types.map((type) => map.getImage(POI_ICON_ALIASES[type] ?? type)).find(Boolean);
  if (icon) map.addImage(id, toPlainSymbol(icon.data, color), { pixelRatio: icon.pixelRatio });
  else map.addImage(id, drawPoiDot(color), { pixelRatio: 2 });
}

const toLngLat = ({ lat, lng }) => [Number(lng), Number(lat)];

const toFeature = (type, coordinates) => ({ type: 'Feature', properties: {}, geometry: { type, coordinates } });

const lineData = (coordinates) => (coordinates.length > 1 ? toFeature('LineString', coordinates) : EMPTY_DATA);

function circleRing([lng, lat], radiusKm) {
  // shortcut: flat-earth circle, use a geodesic formula if trips get near the poles
  const dLat = radiusKm / 111.32;
  const dLng = dLat / Math.cos((lat * Math.PI) / 180);
  return Array.from({ length: 65 }, (_, i) => {
    const angle = ((i % 64) / 64) * 2 * Math.PI;
    return [lng + dLng * Math.cos(angle), lat + dLat * Math.sin(angle)];
  });
}

// maxBounds would force wide screens to zoom in, so center an axis when India's bounds are smaller than the view.
function keepInIndia(maplibregl, container) {
  const { MercatorCoordinate } = maplibregl;
  const sw = MercatorCoordinate.fromLngLat(INDIA_SW);
  const ne = MercatorCoordinate.fromLngLat(INDIA_NE);
  const clampAxis = (value, min, max, half) => (
    max - min <= half * 2 ? (min + max) / 2 : Math.min(max - half, Math.max(min + half, value))
  );
  return (lngLat, requestedZoom) => {
    const minZoom = window.innerWidth >= 960 ? 4 : 3;
    const zoom = Math.min(MAX_ZOOM, Math.max(minZoom, requestedZoom));
    const worldPx = 512 * 2 ** zoom;
    const { x, y } = MercatorCoordinate.fromLngLat(lngLat);
    const center = new MercatorCoordinate(
      clampAxis(x, sw.x, ne.x, container.clientWidth / 2 / worldPx),
      clampAxis(y, ne.y, sw.y, container.clientHeight / 2 / worldPx)
    ).toLngLat();
    return { center, zoom };
  };
}

async function fetchStyle(themeName) {
  const res = await fetch(THEMES[themeName].styleUrl, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function loadInitialStyle(themeName) {
  try {
    return await fetchStyle(themeName);
  } catch (err) {
    console.error('Map style failed to load:', err.message);
    return {
      version: 8,
      sources: {},
      layers: [{ id: 'background', type: 'background', paint: { 'background-color': THEMES[themeName].background } }],
    };
  }
}

// Adds our colors, places and route layers to a provider style. Pass the live sources to keep their data.
function buildStyle(base, themeName, liveSources = {}) {
  const theme = THEMES[themeName];
  const layers = base.layers
    .filter(({ id }) => !id.includes('shield'))
    .map((layer) => (theme.paint[layer.id] ? { ...layer, paint: { ...layer.paint, ...theme.paint[layer.id] } } : layer));
  // The fallback style has no place data.
  if (base.sources.openmaptiles) {
    const roadNames = layers.findIndex((layer) => layer['source-layer'] === 'transportation_name');
    layers.splice(roadNames < 0 ? layers.length : roadNames, 0, poiLayer(themeName));
  }
  const overlaySources = Object.fromEntries(['radius', 'preview', 'route', 'user'].map((id) => [
    id,
    liveSources[id] ?? { type: 'geojson', data: EMPTY_DATA, lineMetrics: id === 'route' },
  ]));
  return { ...base, sources: { ...base.sources, ...overlaySources }, layers: [...layers, ...overlayLayers(theme)] };
}

function readSavedTheme() {
  try {
    return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

function saveTheme(themeName) {
  try {
    localStorage.setItem(THEME_KEY, themeName);
  } catch {
    // Storage can be blocked. The choice then lasts until reload.
  }
}

function getBoundsPadding(map, dockCollapsed) {
  const padding = window.innerWidth >= 960
    ? { left: dockCollapsed ? 48 : 392, top: 48, right: 116, bottom: 48 }
    : { left: 32, top: 32, right: 32, bottom: 240 };
  // MapLibre refuses to fit when padding fills the container.
  const { clientWidth, clientHeight } = map.getContainer();
  const scaleX = Math.min(1, (clientWidth * 0.75) / (padding.left + padding.right));
  const scaleY = Math.min(1, (clientHeight * 0.75) / (padding.top + padding.bottom));
  return {
    left: padding.left * scaleX,
    right: padding.right * scaleX,
    top: padding.top * scaleY,
    bottom: padding.bottom * scaleY,
  };
}

function fitPoints({ map, maplibregl }, points, userLocation, dockCollapsed) {
  if (points.length >= 2) {
    const bounds = points.reduce((acc, point) => acc.extend(point), new maplibregl.LngLatBounds());
    map.fitBounds(bounds, { padding: getBoundsPadding(map, dockCollapsed), maxZoom: 14 });
  } else if (points.length === 1 || userLocation) {
    map.easeTo({ center: points[0] ?? toLngLat(userLocation), zoom: 12 });
  }
}

function StopMarker({ view, loc, index, isSelected, onSelect }) {
  const [element] = useState(() => document.createElement('div'));
  const { bg, fg } = pinFor(index);
  const [lng, lat] = toLngLat(loc);

  useEffect(() => {
    const marker = new view.maplibregl.Marker({ element, anchor: 'bottom' })
      .setLngLat([lng, lat])
      .addTo(view.map);
    return () => marker.remove();
  }, [view, element, lng, lat]);

  return createPortal(
    <button
      type="button"
      className={`map-pin${isSelected ? ' is-selected' : ''}`}
      onClick={() => onSelect?.(index)}
      aria-label={`Stop ${index + 1}: ${loc.name}`}
      aria-pressed={isSelected}
    >
      <svg width="30" height="36" viewBox="0 0 32 40" fill="none" aria-hidden="true">
        <path
          d="M16 1.5C8.544 1.5 2.5 7.544 2.5 15c0 8.5 10.5 19.5 13.5 22.8C19 34.5 29.5 23.5 29.5 15c0-7.456-6.044-13.5-13.5-13.5z"
          fill={bg}
          stroke="#FFFFFF"
          strokeWidth={isSelected ? 2.5 : 2}
        />
        <text x="16" y="19" textAnchor="middle" fontSize="11.5" fontWeight="600" fill={fg} fontFamily="'JetBrains Mono', monospace">
          {index + 1}
        </text>
      </svg>
      <span className="map-pin-tooltip" aria-hidden="true">
        <span className="num" style={{ marginRight: 6 }}>{index + 1}.</span>
        <span>{loc.name}</span>
      </span>
    </button>,
    element
  );
}

function PlacePopup({ view, place, onAdd, onClose }) {
  const [element] = useState(() => document.createElement('div'));

  useEffect(() => {
    const popup = new view.maplibregl.Popup({ className: 'map-place-popup', closeOnClick: false, offset: 10 })
      .setLngLat(toLngLat(place))
      .setDOMContent(element)
      .addTo(view.map);
    popup.on('close', onClose);
    return () => {
      popup.off('close', onClose);
      popup.remove();
    };
  }, [view, element, place, onClose]);

  return createPortal(
    <>
      <p className="map-place-name">{place.name}</p>
      <button type="button" className="btn btn-primary btn-sm btn-block" onClick={onAdd}>
        <Plus size={14} strokeWidth={2} />
        Add to list
      </button>
    </>,
    element
  );
}

const Map = ({
  locations = NO_POINTS,
  routePath = null,
  roadPath = NO_POINTS,
  selectedIndex = null,
  onSelectStop,
  onAddPlace,
  focusPlace = null,
  userLocation = null,
  radiusKm = 0,
  showPreviewLine = false,
  mode = 'roundtrip',
  dockCollapsed = false,
  onLocate,
  locating = false,
  radiusHud = null,
}) => {
  const [container, setContainer] = useState(null);
  const [view, setView] = useState(null);
  const [failed, setFailed] = useState(false);
  const [initialTheme] = useState(readSavedTheme);
  const [theme, setTheme] = useState(initialTheme);
  const appliedTheme = useRef(initialTheme);
  const [place, setPlace] = useState(focusPlace);
  const [lastFocusPlace, setLastFocusPlace] = useState(focusPlace);
  if (focusPlace !== lastFocusPlace) {
    setLastFocusPlace(focusPlace);
    setPlace(focusPlace);
  }
  const addedPlace = useRef(null);
  const closePlace = useCallback(() => setPlace(null), []);
  const displayLocations = routePath ?? locations;

  useEffect(() => {
    if (!container) return undefined;
    let cancelled = false;
    let map;

    (async () => {
      try {
        const [maplibregl, style] = await Promise.all([import('maplibre-gl'), loadInitialStyle(initialTheme)]);
        if (cancelled) return;
        maplibregl.setWorkerUrl(workerUrl);
        map = new maplibregl.Map({
          container,
          style: buildStyle(style, initialTheme),
          center: DEFAULT_CENTER,
          zoom: 4,
          transformConstrain: keepInIndia(maplibregl, container),
          maxZoom: MAX_ZOOM,
          dragRotate: false,
          touchPitch: false,
          attributionControl: { compact: false },
        });
        map.touchZoomRotate.disableRotation();
        map.keyboard.disableRotation();
        map.setMissingStyleImageResolver(async (id) => addPoiImage(map, id));
        appliedTheme.current = initialTheme;
        map.once('style.load', () => {
          setView({ map, maplibregl });
        });
      } catch (err) {
        console.error('Map failed to start:', err);
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      setView(null);
      map?.remove();
    };
  }, [container, initialTheme]);

  useEffect(() => {
    if (!view || appliedTheme.current === theme) return undefined;
    let cancelled = false;
    fetchStyle(theme).then((style) => {
      if (cancelled) return;
      view.map.setStyle(style, {
        transformStyle: (previous, next) => buildStyle(next, theme, previous?.sources),
      });
      appliedTheme.current = theme;
      saveTheme(theme);
    }).catch((err) => {
      if (cancelled) return;
      console.error('Map theme failed to load:', err);
      toast.error('Could not change map colors');
      setTheme(appliedTheme.current);
    });
    return () => { cancelled = true; };
  }, [view, theme]);

  const canAddPlace = Boolean(onAddPlace);
  useEffect(() => {
    if (!view || !canAddPlace || !view.map.getLayer('poi')) return undefined;
    const { map } = view;
    const canvas = map.getCanvas();

    const subscriptions = [
      map.on('click', (e) => {
        // Clicks on stop pins and popups bubble up to the map.
        if (e.originalEvent.target !== canvas) return;
        const [feature] = map.queryRenderedFeatures(e.point, { layers: ['poi'] });
        if (!feature) {
          setPlace(null);
          return;
        }
        const [lng, lat] = feature.geometry.coordinates;
        setPlace({ name: feature.properties.name_en || feature.properties.name, lat, lng });
      }),
      map.on('mouseenter', 'poi', () => { canvas.style.cursor = 'pointer'; }),
      map.on('mouseleave', 'poi', () => { canvas.style.cursor = ''; }),
    ];
    return () => subscriptions.forEach((subscription) => subscription.unsubscribe());
  }, [view, canAddPlace]);

  const routeCoordinates = useMemo(
    () => (roadPath.length > 1 ? roadPath.map(toLngLat) : NO_POINTS),
    [roadPath]
  );

  const previewCoordinates = useMemo(() => {
    if (!showPreviewLine || routeCoordinates.length > 1 || displayLocations.length < 2) return NO_POINTS;
    const pts = displayLocations.map(toLngLat);
    if (mode !== 'oneway') pts.push(pts[0]);
    return pts;
  }, [showPreviewLine, routeCoordinates.length, displayLocations, mode]);

  useEffect(() => {
    view?.map.getSource('preview').setData(lineData(previewCoordinates));
  }, [view, previewCoordinates]);

  useEffect(() => {
    if (!view) return;
    const center = userLocation && toLngLat(userLocation);
    view.map.getSource('user').setData(center ? toFeature('Point', center) : EMPTY_DATA);
    view.map.getSource('radius').setData(
      center && radiusKm > 0 ? toFeature('Polygon', [circleRing(center, radiusKm)]) : EMPTY_DATA
    );
  }, [view, userLocation, radiusKm]);

  useEffect(() => {
    if (!view) return undefined;
    const { map } = view;
    const animate = routeCoordinates.length > 1
      && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame;
    let cancelled = false;

    const drawTo = (progress) => map.setPaintProperty(
      'route',
      'line-gradient',
      progress < 1 ? ['step', ['line-progress'], ROUTE_COLOR, progress, 'rgba(0, 0, 0, 0)'] : undefined
    );

    drawTo(animate ? 0.001 : 1);
    map.getSource('route').setData(lineData(routeCoordinates)).then(() => {
      if (cancelled || !animate) return;
      const start = performance.now();
      const tick = (now) => {
        const t = Math.min(1, Math.max(0, (now - start) / ROUTE_DRAW_MS));
        drawTo(Math.max(0.001, 1 - (1 - t) ** 4));
        if (t < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }).catch((err) => {
      if (!cancelled) console.error('Route line failed to draw:', err);
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [view, routeCoordinates]);

  const fitRoute = useCallback(() => {
    if (!view) return;
    const points = routeCoordinates.length > 1 ? routeCoordinates : displayLocations.map(toLngLat);
    fitPoints(view, points, userLocation, dockCollapsed);
  }, [view, routeCoordinates, displayLocations, userLocation, dockCollapsed]);

  const pointsKey = useMemo(() => {
    const locs = displayLocations.map((l) => `${Number(l.lat).toFixed(4)},${Number(l.lng).toFixed(4)}`).join('|');
    return `${locs}#${routeCoordinates.length}#${userLocation?.lat ?? ''},${userLocation?.lng ?? ''}#${radiusKm}`;
  }, [displayLocations, routeCoordinates.length, userLocation?.lat, userLocation?.lng, radiusKm]);

  useEffect(() => {
    if (!view) return;
    const lastStop = displayLocations[displayLocations.length - 1];
    const added = addedPlace.current;
    addedPlace.current = null;
    // Keep the current view after a map pick, so more places nearby can be added.
    if (added && lastStop?.lat === added.lat && lastStop?.lng === added.lng) return;
    if (userLocation && radiusKm > 0 && displayLocations.length === 0) {
      const { map, maplibregl } = view;
      const center = new maplibregl.LngLat(...toLngLat(userLocation));
      map.fitBounds(maplibregl.LngLatBounds.fromLngLat(center, radiusKm * 1000), {
        padding: getBoundsPadding(map, dockCollapsed),
        maxZoom: 13,
      });
      return;
    }
    fitRoute();
  }, [pointsKey, dockCollapsed, view]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const loc = selectedIndex == null ? null : displayLocations[selectedIndex];
    if (!view || !loc) return;
    view.map.easeTo({
      center: toLngLat(loc),
      zoom: Math.max(view.map.getZoom(), 12),
      offset: window.innerWidth >= 960 && !dockCollapsed ? [210, 0] : [0, 0],
    });
  }, [selectedIndex, displayLocations, dockCollapsed, view]);

  useEffect(() => {
    if (!view || !focusPlace) return;
    const { map } = view;
    const isDesktop = window.innerWidth >= 960;
    map.flyTo({
      center: toLngLat(focusPlace),
      zoom: 16,
      // Keep the place clear of the dock: left rail on desktop, bottom sheet on mobile.
      offset: isDesktop ? [dockCollapsed ? 0 : 210, 0] : [0, -map.getContainer().clientHeight * 0.25],
    });
  }, [focusPlace, view]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <div ref={setContainer} style={CONTAINER_STYLE} />
      {failed && <p className="map-unavailable" role="status">Map unavailable in this browser.</p>}

      {view && displayLocations.map((loc, index) => (
        <StopMarker
          key={loc.id ?? `${loc.lat}-${loc.lng}-${index}`}
          view={view}
          loc={loc}
          index={index}
          isSelected={selectedIndex === index}
          onSelect={onSelectStop}
        />
      ))}

      {view && place && (
        <PlacePopup
          view={view}
          place={place}
          onClose={closePlace}
          onAdd={() => {
            addedPlace.current = place;
            onAddPlace(place);
            setPlace(null);
          }}
        />
      )}

      <div className="map-hud-right">
        {radiusHud}

        <div className="map-hud-cluster" role="group" aria-label="Map controls">
          <button
            type="button"
            className="map-hud-btn"
            onClick={() => view?.map.zoomIn()}
            title="Zoom in"
            aria-label="Zoom in"
          >
            <Plus size={16} strokeWidth={2} />
          </button>
          <button
            type="button"
            className="map-hud-btn"
            onClick={() => view?.map.zoomOut()}
            title="Zoom out"
            aria-label="Zoom out"
          >
            <Minus size={16} strokeWidth={2} />
          </button>
          <button
            type="button"
            className="map-hud-btn"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            disabled={!view}
            title={theme === 'dark' ? 'Light map' : 'Dark map'}
            aria-label={theme === 'dark' ? 'Switch to light map' : 'Switch to dark map'}
          >
            {theme === 'dark' ? <Sun size={16} strokeWidth={2} /> : <Moon size={16} strokeWidth={2} />}
          </button>
          {(displayLocations.length > 0 || userLocation) && (
            <button
              type="button"
              className="map-hud-btn"
              onClick={fitRoute}
              title="Fit route in view"
              aria-label="Fit route in view"
            >
              <Maximize2 size={15} strokeWidth={2} />
            </button>
          )}
          {onLocate && (
            <button
              type="button"
              className={`map-hud-btn${userLocation ? ' is-active' : ''}`}
              onClick={onLocate}
              disabled={locating}
              title="Use current location"
              aria-label="Use current location"
            >
              {locating ? <span className="spinner" /> : <Locate size={16} strokeWidth={2} />}
            </button>
          )}
        </div>
      </div>
    </>
  );
};

export default Map;
