// Turns a lat/lng into a human-readable address using OpenStreetMap's free
// Nominatim API (no key needed -- matches the Leaflet/OSM tiles already used
// by FleetMap.jsx, rather than pulling in a second, paid mapping provider).
//
// Nominatim's usage policy caps public callers at ~1 request/second and asks
// that results be cached rather than re-fetched -- this module does both: a
// session-lifetime cache keyed by coordinates rounded to ~11m, and a single
// global queue that drains one request per second no matter how many map
// rows ask at once. For a small team's live map this stays comfortably
// within fair use; a high-employee-count deployment should swap this for a
// self-hosted Nominatim instance or a paid geocoder instead.

const cache = new Map(); // "lat,lng" (rounded) -> address string
const inflight = new Map(); // same key -> in-progress Promise, so concurrent callers share one request
let queueTail = Promise.resolve();

function roundedKey(lat, lng) {
  return `${lat.toFixed(4)},${lng.toFixed(4)}`;
}

// Nominatim returns a long structured address; this keeps it to a short,
// readable line (road/area, city) instead of the full string with country,
// postcode, etc.
function shortenAddress(result) {
  const a = result.address || {};
  const primary = a.road || a.suburb || a.neighbourhood || a.hamlet || a.village;
  const locality = a.city || a.town || a.county;
  const parts = [primary, locality].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : result.display_name || null;
}

async function fetchAddress(lat, lng) {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=16&addressdetails=1`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  const data = await res.json();
  return shortenAddress(data);
}

export function reverseGeocode(lat, lng) {
  if (lat == null || lng == null) return Promise.resolve(null);
  const key = roundedKey(lat, lng);

  if (cache.has(key)) return Promise.resolve(cache.get(key));
  if (inflight.has(key)) return inflight.get(key);

  const promise = new Promise((resolve) => {
    queueTail = queueTail
      .then(() => fetchAddress(lat, lng))
      .catch(() => null) // a failed lookup shouldn't break the queue for the next row
      .then((address) => {
        cache.set(key, address);
        inflight.delete(key);
        resolve(address);
        // Nominatim's fair-use limit is ~1 req/s -- space queued requests out.
        return new Promise((r) => setTimeout(r, 1000));
      });
  });

  inflight.set(key, promise);
  return promise;
}
