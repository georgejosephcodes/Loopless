/**
 * Builds a Google Maps multi-stop directions URL from ordered route locations.
 * Works purely from real lat/lng coordinates returned by the backend.
 */
export function buildGoogleMapsUrl(locations = [], mode = 'roundtrip') {
  if (!Array.isArray(locations) || locations.length === 0) return null;

  const coord = (loc) => `${Number(loc.lat)},${Number(loc.lng)}`;
  const origin = coord(locations[0]);

  if (locations.length === 1) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(origin)}`;
  }

  const isRoundTrip = mode !== 'oneway';
  const destination = isRoundTrip ? origin : coord(locations[locations.length - 1]);
  const middle = isRoundTrip ? locations.slice(1) : locations.slice(1, -1);

  const params = new URLSearchParams({
    api: '1',
    origin,
    destination,
    travelmode: 'driving',
  });

  if (middle.length > 0) {
    params.set('waypoints', middle.map(coord).join('|'));
  }

  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

