// Client-side reimplementation of the backend's utils/geo.js (haversineKm /
// totalTrackKm) -- that module exists server-side but is never imported by
// any controller, so no endpoint returns a computed distance. GET /location
// already returns the raw pings needed, so this recomputes the same math
// over them rather than adding a new backend endpoint for it.
const EARTH_RADIUS_KM = 6371;

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

export function haversineKm(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

export function totalTrackKm(points) {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += haversineKm(points[i - 1], points[i]);
  return total;
}

// Heuristic, not exact: pings arrive roughly every ~10 minutes, so a "stop"
// here means 2+ consecutive pings within STOP_RADIUS_KM of each other --
// good enough to flag "stayed in one place a while" but it can miss short
// stops between pings or misread GPS drift while stationary as movement.
// Surfaced in the UI as an approximation, not a precise stop-detection feature.
const STOP_RADIUS_KM = 0.3;

export function detectStops(points) {
  const stops = [];
  let clusterStart = null;

  for (let i = 1; i < points.length; i++) {
    const dist = haversineKm(points[i - 1], points[i]);
    if (dist <= STOP_RADIUS_KM) {
      if (clusterStart === null) clusterStart = i - 1;
    } else if (clusterStart !== null) {
      stops.push({ lat: points[clusterStart].lat, lng: points[clusterStart].lng, from: points[clusterStart].timestamp, to: points[i - 1].timestamp });
      clusterStart = null;
    }
  }
  if (clusterStart !== null) {
    const last = points[points.length - 1];
    stops.push({ lat: points[clusterStart].lat, lng: points[clusterStart].lng, from: points[clusterStart].timestamp, to: last.timestamp });
  }
  return stops;
}
