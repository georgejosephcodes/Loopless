import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MapContainer,
  Marker,
  Polyline,
  Tooltip,
  useMap,
  CircleMarker,
  Circle,
  AttributionControl,
} from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Plus, Minus, Maximize2, Locate } from 'lucide-react';
import { pinFor } from '../constants/pins';
import './Map.css';

delete L.Icon.Default.prototype._getIconUrl;

L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

const CONTAINER_STYLE = { width: '100%', height: '100%' };
const DEFAULT_CENTER = { lat: 20.5937, lng: 78.9629 };
const GEOAPIFY_KEY = import.meta.env.VITE_GEOAPIFY_API_KEY;
const RETINA = L.Browser.retina ? '@2x' : '';
const MAX_CONCURRENT_TILES = 2;
const MIN_TILE_INTERVAL_MS = 220; // Keep Geoapify under 5 req/s burst limit.
const TILE_LOAD_TIMEOUT_MS = 8000;

const getTileProviders = () => {
  const providers = [];
  if (GEOAPIFY_KEY) {
    providers.push({
      id: 'geoapify',
      url: `https://maps.geoapify.com/v1/tile/dark-matter/{z}/{x}/{y}${RETINA}.png?apiKey=${GEOAPIFY_KEY}`,
      subdomains: '',
      className: '',
      maxZoom: 20,
      attribution:
        'Powered by <a href="https://www.geoapify.com/">Geoapify</a> | &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    });
  }
  providers.push({
    id: 'osm-dark',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    subdomains: 'abc',
    className: 'atlas-tiles-dark',
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  });
  return providers;
};

const ROUTE_COLOR = '#1E90FF';
const ROUTE_CASING = '#0D0D0D';
const PREVIEW_COLOR = '#8B8B96';
const USER_COLOR = '#1E90FF';
const RADIUS_COLOR = '#00FF85';

// Rate-spaced TileLayer with timeout safety so Geoapify bursts never stall or drop tiles.
const ThrottledTileLayer = L.TileLayer.extend({
  initialize(url, options) {
    L.TileLayer.prototype.initialize.call(this, url, options);
    this._tileQueue = [];
    this._activeLoads = 0;
    this._lastStartAt = 0;
    this._drainTimer = null;
    this._abortedTiles = new WeakSet();
  },

  onAdd(map) {
    L.TileLayer.prototype.onAdd.call(this, map);
    this.on('tileunload', this._handleTileUnload, this);
  },

  onRemove(map) {
    this.off('tileunload', this._handleTileUnload, this);
    if (this._drainTimer) {
      window.clearTimeout(this._drainTimer);
      this._drainTimer = null;
    }
    this._tileQueue = [];
    this._activeLoads = 0;
    L.TileLayer.prototype.onRemove.call(this, map);
  },

  _handleTileUnload(e) {
    if (e?.tile) this._abortedTiles.add(e.tile);
  },

  createTile(coords, done) {
    const tile = document.createElement('img');
    tile.alt = '';
    tile.setAttribute('role', 'presentation');
    if (this.options.crossOrigin || this.options.crossOrigin === '') {
      tile.crossOrigin = this.options.crossOrigin === true ? '' : this.options.crossOrigin;
    }
    this._enqueueTile(tile, this.getTileUrl(coords), done, 0);
    return tile;
  },

  _enqueueTile(tile, url, done, attempt) {
    this._tileQueue.push({ tile, url, done, attempt });
    this._drainQueue();
  },

  _scheduleDrain(delayMs) {
    if (this._drainTimer || !this._map) return;
    this._drainTimer = window.setTimeout(() => {
      this._drainTimer = null;
      this._drainQueue();
    }, delayMs);
  },

  _drainQueue() {
    while (this._activeLoads < MAX_CONCURRENT_TILES && this._tileQueue.length > 0) {
      const next = this._tileQueue[0];
      if (!next || this._abortedTiles.has(next.tile) || !this._map) {
        this._tileQueue.shift();
        continue;
      }

      const elapsed = Date.now() - this._lastStartAt;
      if (elapsed < MIN_TILE_INTERVAL_MS) {
        this._scheduleDrain(MIN_TILE_INTERVAL_MS - elapsed);
        return;
      }

      const job = this._tileQueue.shift();
      this._lastStartAt = Date.now();
      this._activeLoads += 1;
      let settled = false;
      let timeoutId = null;

      const finish = () => {
        if (settled) return;
        settled = true;
        if (timeoutId) window.clearTimeout(timeoutId);
        this._activeLoads = Math.max(0, this._activeLoads - 1);
        job.tile.onload = null;
        job.tile.onerror = null;
        this._drainQueue();
      };

      const failOrRetry = () => {
        finish();
        if (this._abortedTiles.has(job.tile) || !this._map) return;
        if (job.attempt < 2) {
          const delay = 650 * (job.attempt + 1) + Math.floor(Math.random() * 200);
          window.setTimeout(() => {
            if (!this._abortedTiles.has(job.tile) && this._map) {
              this._enqueueTile(job.tile, job.url, job.done, job.attempt + 1);
            }
          }, delay);
        } else {
          job.done(new Error('Tile failed to load'), job.tile);
        }
      };

      timeoutId = window.setTimeout(failOrRetry, TILE_LOAD_TIMEOUT_MS);

      job.tile.onload = () => {
        finish();
        if (!this._abortedTiles.has(job.tile)) {
          job.done(null, job.tile);
        }
      };

      job.tile.onerror = failOrRetry;
      job.tile.src = job.attempt === 0 ? job.url : `${job.url}${job.url.includes('?') ? '&' : '?'}retry=${job.attempt}`;
    }
  },
});

function AtlasTiles() {
  const map = useMap();
  const providers = useMemo(() => getTileProviders(), []);
  const [providerIdx, setProviderIdx] = useState(0);
  const cfg = providers[Math.min(providerIdx, providers.length - 1)];

  useEffect(() => {
    let errorCount = 0;
    let switched = false;

    const LayerCtor = cfg.id === 'geoapify' ? ThrottledTileLayer : L.TileLayer;
    const layer = new LayerCtor(cfg.url, {
      attribution: cfg.attribution,
      ...(cfg.subdomains ? { subdomains: cfg.subdomains } : {}),
      className: cfg.className,
      maxZoom: cfg.maxZoom,
      keepBuffer: cfg.id === 'geoapify' ? 2 : 4,
      updateWhenIdle: cfg.id === 'geoapify',
      updateWhenZooming: false,
    });

    const handleTileError = () => {
      errorCount += 1;
      if (!switched && errorCount >= 3 && providerIdx < providers.length - 1) {
        switched = true;
        setProviderIdx((i) => Math.min(i + 1, providers.length - 1));
      }
    };

    layer.on('tileerror', handleTileError);
    layer.addTo(map);
    return () => {
      layer.off('tileerror', handleTileError);
      layer.remove();
    };
  }, [map, cfg, providerIdx, providers.length]);

  return null;
}

function AnimatedRouteLine({ coordinates, casingColor, strokeColor }) {
  const lineRef = useRef(null);

  useEffect(() => {
    const path = lineRef.current?._path;
    if (!path || typeof path.getTotalLength !== 'function') return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;

    const length = path.getTotalLength();
    if (!Number.isFinite(length) || length <= 0) return undefined;

    path.style.transition = 'none';
    path.style.strokeDasharray = `${length}`;
    path.style.strokeDashoffset = `${length}`;
    path.getBoundingClientRect();

    path.style.transition = 'stroke-dashoffset 520ms cubic-bezier(0.22, 1, 0.36, 1)';
    path.style.strokeDashoffset = '0';

    const clearDash = () => {
      path.style.strokeDasharray = '';
      path.style.strokeDashoffset = '';
      path.style.transition = '';
    };
    path.addEventListener('transitionend', clearDash, { once: true });
    const fallbackTimer = window.setTimeout(clearDash, 650);
    return () => {
      window.clearTimeout(fallbackTimer);
      path.removeEventListener('transitionend', clearDash);
    };
  }, [coordinates]);

  return (
    <>
      <Polyline
        positions={coordinates}
        pathOptions={{ color: casingColor, weight: 7, opacity: 0.92, lineCap: 'round', lineJoin: 'round' }}
      />
      <Polyline
        ref={lineRef}
        positions={coordinates}
        pathOptions={{ color: strokeColor, weight: 4, opacity: 1, lineCap: 'round', lineJoin: 'round' }}
      />
    </>
  );
}

function createPinIcon(index, isSelected) {
  const { bg, fg } = pinFor(index);
  const w = 30;
  const h = 36;

  return L.divIcon({
    className: 'map-pin',
    html: `
      <div class="map-pin-inner${isSelected ? ' is-selected' : ''}">
        <svg width="${w}" height="${h}" viewBox="0 0 32 40" fill="none" xmlns="http://www.w3.org/2000/svg" style="display:block;">
          <path d="M16 1.5C8.544 1.5 2.5 7.544 2.5 15c0 8.5 10.5 19.5 13.5 22.8C19 34.5 29.5 23.5 29.5 15c0-7.456-6.044-13.5-13.5-13.5z" fill="${bg}" stroke="#FFFFFF" stroke-width="${isSelected ? 2.5 : 2}"/>
          <text x="16" y="19" text-anchor="middle" font-size="11.5" font-weight="600" fill="${fg}" font-family="'JetBrains Mono', monospace">${index + 1}</text>
        </svg>
      </div>
    `,
    iconSize: [w, h],
    iconAnchor: [w / 2, h],
  });
}

function getBoundsPadding(dockCollapsed) {
  const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 960;
  if (isDesktop) {
    return {
      paddingTopLeft: [dockCollapsed ? 48 : 392, 48],
      paddingBottomRight: [116, 48],
    };
  }
  return {
    paddingTopLeft: [32, 32],
    paddingBottomRight: [32, 240],
  };
}

function MapController({
  mapRef,
  displayLocations,
  routeCoordinates,
  selectedIndex,
  userLocation,
  radiusKm,
  dockCollapsed,
}) {
  const map = useMap();

  useEffect(() => {
    mapRef.current = map;
    return () => {
      mapRef.current = null;
    };
  }, [map, mapRef]);

  useEffect(() => {
    const container = map.getContainer();
    if (!container || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [map]);

  const pointsKey = useMemo(() => {
    const locs = displayLocations.map((l) => `${Number(l.lat).toFixed(4)},${Number(l.lng).toFixed(4)}`).join('|');
    return `${locs}#${routeCoordinates.length}#${userLocation?.lat ?? ''},${userLocation?.lng ?? ''}#${radiusKm}`;
  }, [displayLocations, routeCoordinates.length, userLocation?.lat, userLocation?.lng, radiusKm]);

  useEffect(() => {
    const padding = getBoundsPadding(dockCollapsed);

    if (userLocation && radiusKm > 0 && displayLocations.length === 0) {
      const circleBounds = L.latLng(userLocation.lat, userLocation.lng).toBounds(radiusKm * 2000);
      map.fitBounds(circleBounds, { ...padding, maxZoom: 14, animate: true });
      return;
    }

    const pts = routeCoordinates.length > 1
      ? routeCoordinates
      : displayLocations.map((l) => [Number(l.lat), Number(l.lng)]);

    if (pts.length === 1) {
      map.setView(pts[0], 13, { animate: true });
      return;
    }

    if (pts.length >= 2) {
      const bounds = L.latLngBounds(pts);
      if (bounds.isValid()) {
        map.fitBounds(bounds, { ...padding, maxZoom: 15, animate: true });
      }
      return;
    }

    if (userLocation) {
      map.setView([userLocation.lat, userLocation.lng], 13, { animate: true });
    }
  }, [pointsKey, dockCollapsed, map]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (selectedIndex == null) return;
    const loc = displayLocations[selectedIndex];
    if (!loc) return;
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 960;
    const targetLatLng = L.latLng(Number(loc.lat), Number(loc.lng));
    const zoom = Math.max(map.getZoom(), 13);

    if (isDesktop && !dockCollapsed) {
      const targetPoint = map.project(targetLatLng, zoom).subtract([210, 0]);
      const offsetLatLng = map.unproject(targetPoint, zoom);
      map.setView(offsetLatLng, zoom, { animate: true });
    } else {
      map.setView(targetLatLng, zoom, { animate: true });
    }
  }, [selectedIndex, displayLocations, dockCollapsed, map]);

  return null;
}

const Map = ({
  locations = [],
  routePath = null,
  roadPath = [],
  selectedIndex = null,
  onSelectStop,
  userLocation = null,
  radiusKm = 0,
  showPreviewLine = false,
  mode = 'roundtrip',
  dockCollapsed = false,
  onLocate,
  locating = false,
  radiusHud = null,
}) => {
  const mapRef = useRef(null);
  const displayLocations = routePath ?? locations;

  const routeCoordinates = useMemo(
    () => (roadPath.length > 1 ? roadPath.map((point) => [point.lat, point.lng]) : []),
    [roadPath]
  );

  const previewCoordinates = useMemo(() => {
    if (!showPreviewLine || routeCoordinates.length > 1 || displayLocations.length < 2) return [];
    const pts = displayLocations.map((l) => [Number(l.lat), Number(l.lng)]);
    if (mode !== 'oneway' && pts.length >= 2) {
      pts.push(pts[0]);
    }
    return pts;
  }, [showPreviewLine, routeCoordinates.length, displayLocations, mode]);

  const handleFitBounds = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const padding = getBoundsPadding(dockCollapsed);
    const pts = routeCoordinates.length > 1
      ? routeCoordinates
      : displayLocations.map((l) => [Number(l.lat), Number(l.lng)]);
    if (pts.length === 1) {
      map.setView(pts[0], 13, { animate: true });
    } else if (pts.length >= 2) {
      map.fitBounds(L.latLngBounds(pts), { ...padding, maxZoom: 15, animate: true });
    } else if (userLocation) {
      map.setView([userLocation.lat, userLocation.lng], 13, { animate: true });
    } else {
      map.setView([DEFAULT_CENTER.lat, DEFAULT_CENTER.lng], 5, { animate: true });
    }
  }, [dockCollapsed, routeCoordinates, displayLocations, userLocation]);

  return (
    <>
      <MapContainer
        style={CONTAINER_STYLE}
        center={[DEFAULT_CENTER.lat, DEFAULT_CENTER.lng]}
        zoom={5}
        zoomControl={false}
        attributionControl={false}
      >
        <AttributionControl position="bottomright" />
        <AtlasTiles />

        <MapController
          mapRef={mapRef}
          displayLocations={displayLocations}
          routeCoordinates={routeCoordinates}
          selectedIndex={selectedIndex}
          userLocation={userLocation}
          radiusKm={radiusKm}
          dockCollapsed={dockCollapsed}
        />

        {userLocation && (
          <CircleMarker
            center={[userLocation.lat, userLocation.lng]}
            radius={7}
            pathOptions={{ color: '#FFFFFF', weight: 2.5, fillColor: USER_COLOR, fillOpacity: 1 }}
          />
        )}

        {userLocation && radiusKm > 0 && (
          <Circle
            center={[userLocation.lat, userLocation.lng]}
            radius={radiusKm * 1000}
            pathOptions={{
              color: RADIUS_COLOR,
              weight: 2,
              dashArray: '6 4',
              fillColor: RADIUS_COLOR,
              fillOpacity: 0.08,
            }}
          />
        )}

        {previewCoordinates.length > 1 && (
          <Polyline
            positions={previewCoordinates}
            pathOptions={{
              color: PREVIEW_COLOR,
              weight: 2.5,
              opacity: 0.72,
              dashArray: '6 6',
            }}
          />
        )}

        {routeCoordinates.length > 1 && (
          <AnimatedRouteLine
            coordinates={routeCoordinates}
            casingColor={ROUTE_CASING}
            strokeColor={ROUTE_COLOR}
          />
        )}

        {displayLocations.map((loc, index) => (
          <Marker
            key={loc.id ?? `${loc.lat}-${loc.lng}-${index}`}
            position={[loc.lat, loc.lng]}
            icon={createPinIcon(index, selectedIndex === index)}
            zIndexOffset={selectedIndex === index ? 1000 : 0}
            eventHandlers={
              onSelectStop
                ? {
                    click: () => onSelectStop(index),
                  }
                : undefined
            }
          >
            <Tooltip direction="top" offset={[0, -34]} className="map-pin-tooltip">
              <span className="num" style={{ marginRight: 6 }}>{index + 1}.</span>
              <span>{loc.name}</span>
            </Tooltip>
          </Marker>
        ))}
      </MapContainer>

      <div className="map-hud-right">
        {radiusHud}

        <div className="map-hud-cluster" role="group" aria-label="Map controls">
          <button
            type="button"
            className="map-hud-btn"
            onClick={() => mapRef.current?.zoomIn()}
            title="Zoom in"
            aria-label="Zoom in"
          >
            <Plus size={16} strokeWidth={2} />
          </button>
          <button
            type="button"
            className="map-hud-btn"
            onClick={() => mapRef.current?.zoomOut()}
            title="Zoom out"
            aria-label="Zoom out"
          >
            <Minus size={16} strokeWidth={2} />
          </button>
          {(displayLocations.length > 0 || userLocation) && (
            <button
              type="button"
              className="map-hud-btn"
              onClick={handleFitBounds}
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
