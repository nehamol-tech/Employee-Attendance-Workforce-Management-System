import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from "react-leaflet";
import L from "leaflet";
import { STATUS_META, relativeTime } from "../../utils/liveTrackingStatus";
import { detectStops } from "../../utils/geoClient";

const INDIA_DEFAULT_CENTER = [20.5937, 78.9629];
const INDIA_DEFAULT_ZOOM = 5;

function markerIcon(status, selected) {
  const color = STATUS_META[status].color;
  const size = selected ? 22 : 16;
  return L.divIcon({
    className: "",
    html: `<div style="
      width:${size}px;height:${size}px;border-radius:50%;
      background:${color};border:2px solid #fff;
      box-shadow:0 0 0 1px ${color}, 0 2px 5px rgba(0,0,0,0.35);
    "></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function stopIcon() {
  return L.divIcon({
    className: "",
    html: `<div style="width:10px;height:10px;border-radius:50%;background:#fff;border:2px solid #b45309;"></div>`,
    iconSize: [10, 10],
    iconAnchor: [5, 5],
  });
}

// Recenters when a different employee is selected, without fighting anyone
// panning the map between polls.
function FlyToOnSelect({ position }) {
  const map = useMap();
  useEffect(() => {
    if (position) map.flyTo(position, Math.max(map.getZoom(), 14), { duration: 0.6 });
  }, [position, map]);
  return null;
}

// A plain button placed inside MapContainer's DOM (not a Leaflet control) --
// react-leaflet is fine with ordinary children as long as they're
// positioned via CSS, and useMap() still works since it's rendered inside
// the MapContainer tree.
function FitAllControl({ positions }) {
  const map = useMap();
  return (
    <button
      type="button"
      className="map-control-btn map-fit-btn"
      onClick={() => positions.length > 0 && map.fitBounds(positions, { padding: [40, 40] })}
      disabled={positions.length === 0}
    >
      Fit all
    </button>
  );
}

export default function FleetMap({ employees, selectedId, onSelect, route }) {
  const containerRef = useRef(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    function onChange() {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
    }
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      containerRef.current?.requestFullscreen?.();
    }
  }

  const located = employees.filter((e) => e.lastLocation?.recordedAt);
  const positions = located.map((e) => [e.lastLocation.lat, e.lastLocation.lng]);
  const selected = employees.find((e) => e.id === selectedId) || null;
  const selectedPosition = selected?.lastLocation?.recordedAt ? [selected.lastLocation.lat, selected.lastLocation.lng] : null;

  const routePositions = useMemo(() => (route || []).map((p) => [p.lat, p.lng]), [route]);
  const stops = useMemo(
    () => detectStops((route || []).map((p) => ({ lat: p.lat, lng: p.lng, timestamp: p.timestamp }))),
    [route]
  );

  const initialCenter = positions.length > 0 ? positions[0] : INDIA_DEFAULT_CENTER;
  const initialZoom = positions.length > 0 ? 12 : INDIA_DEFAULT_ZOOM;

  return (
    <div ref={containerRef} className={"map-surface" + (isFullscreen ? " map-fullscreen" : "")}>
      <MapContainer center={initialCenter} zoom={initialZoom} style={{ height: "100%", width: "100%" }}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {located.map((e) => (
          <Marker
            key={e.id}
            position={[e.lastLocation.lat, e.lastLocation.lng]}
            icon={markerIcon(e.status, e.id === selectedId)}
            eventHandlers={{ click: () => onSelect(e.id) }}
          >
            <Popup>
              <strong>{e.name}</strong> ({e.employeeCode})
              <br />
              {e.vehicleNumber && (
                <>
                  Vehicle: {e.vehicleNumber}
                  <br />
                </>
              )}
              Status: {STATUS_META[e.status].label}
              <br />
              Lat/Lng: {e.lastLocation.lat.toFixed(5)}, {e.lastLocation.lng.toFixed(5)}
              <br />
              {relativeTime(e.lastLocation.recordedAt)}
              {e.currentOdometer != null && (
                <>
                  <br />
                  Odometer: {e.currentOdometer.toLocaleString()} km
                </>
              )}
            </Popup>
          </Marker>
        ))}

        {routePositions.length > 1 && <Polyline positions={routePositions} pathOptions={{ color: "#1b5e20", weight: 3 }} />}
        {stops.map((s, i) => (
          <Marker key={i} position={[s.lat, s.lng]} icon={stopIcon()} />
        ))}

        <FlyToOnSelect position={selectedPosition} />
        <FitAllControl positions={positions} />
      </MapContainer>

      <button type="button" className="map-control-btn map-fullscreen-btn" onClick={toggleFullscreen}>
        {isFullscreen ? "Exit fullscreen" : "Fullscreen"}
      </button>

      <div className="map-legend">
        {Object.entries(STATUS_META).map(([key, meta]) => (
          <span key={key} className="map-legend-item">
            <span className="map-legend-dot" style={{ background: meta.color }} />
            {meta.label}
          </span>
        ))}
      </div>
    </div>
  );
}
