import { useMemo } from "react";
import { STATUS_META, relativeTime } from "../../utils/liveTrackingStatus";
import { totalTrackKm, detectStops } from "../../utils/geoClient";

function formatTime(iso) {
  if (!iso) return "--";
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export default function EmployeeDetailPanel({ employee, vehicle, route, routeLoading, routeError, selectedDate, onDateChange, onBack }) {
  const meta = STATUS_META[employee.status];
  const record = employee.attendanceRecord;

  const routeStats = useMemo(() => {
    if (!route || route.length === 0) return null;
    const points = route.map((p) => ({ lat: p.lat, lng: p.lng, timestamp: p.timestamp }));
    return {
      distanceKm: totalTrackKm(points).toFixed(1),
      startTime: points[0].timestamp,
      endTime: points[points.length - 1].timestamp,
      stops: detectStops(points),
    };
  }, [route]);

  return (
    <div className="map-sidebar-inner">
      <button type="button" className="btn-link" onClick={onBack} style={{ alignSelf: "flex-start", marginBottom: 8 }}>
        ← Back to list
      </button>

      <div className="detail-panel-scroll">
        <div className="card" style={{ padding: 14, marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div style={{ fontWeight: 700, color: "var(--text-h)" }}>{employee.name}</div>
              <div className="text-muted" style={{ fontSize: 12 }}>{employee.employeeCode}</div>
            </div>
            <span className={`badge ${meta.badgeClass}`}>{meta.label}</span>
          </div>

          <dl className="detail-grid" style={{ marginTop: 12 }}>
            <dt>Last updated</dt>
            <dd>{relativeTime(employee.lastLocation?.recordedAt)}</dd>

            <dt>Latitude</dt>
            <dd>{employee.lastLocation?.lat != null ? employee.lastLocation.lat.toFixed(5) : "--"}</dd>

            <dt>Longitude</dt>
            <dd>{employee.lastLocation?.lng != null ? employee.lastLocation.lng.toFixed(5) : "--"}</dd>

            <dt>Attendance today</dt>
            <dd>
              {record
                ? `In ${formatTime(record.punchIn?.time)}${record.punchOut ? ` · Out ${formatTime(record.punchOut.time)}` : " · still on shift"}`
                : "Not punched in today"}
            </dd>

            <dt>Current odometer</dt>
            <dd>
              {employee.currentOdometer != null ? (
                `${employee.currentOdometer.toLocaleString()} km`
              ) : (
                <span className="text-muted">Not available today</span>
              )}
            </dd>
          </dl>
        </div>

        <div className="card" style={{ padding: 14, marginBottom: 12 }}>
          <h3 style={{ marginBottom: 8 }}>Vehicle</h3>
          {employee.vehicle ? (
            <dl className="detail-grid">
              <dt>Number</dt>
              <dd>{employee.vehicle.vehicleNumber}</dd>
              <dt>Model</dt>
              <dd>{vehicle?.model || <span className="text-muted">Not recorded</span>}</dd>
              <dt>Type</dt>
              <dd>{employee.vehicle.type}</dd>
            </dl>
          ) : (
            <p className="text-muted">No vehicle assigned.</p>
          )}
        </div>

        <div className="card" style={{ padding: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <h3>Route history</h3>
            <input type="date" value={selectedDate} onChange={(e) => onDateChange(e.target.value)} />
          </div>

          {routeLoading ? (
            <p className="text-muted">Loading route...</p>
          ) : routeError ? (
            <p className="error-text">{routeError}</p>
          ) : !route || route.length === 0 ? (
            <p className="text-muted">No location pings recorded on this date.</p>
          ) : (
            <dl className="detail-grid">
              <dt>Total distance</dt>
              <dd>{routeStats.distanceKm} km (approx.)</dd>
              <dt>Start time</dt>
              <dd>{formatTime(routeStats.startTime)}</dd>
              <dt>End time</dt>
              <dd>{formatTime(routeStats.endTime)}</dd>
              <dt>Stops</dt>
              <dd>
                {routeStats.stops.length}
                <div className="text-muted" style={{ fontSize: 11 }}>
                  Approximate -- based on ~10 min ping intervals, may miss short stops
                </div>
              </dd>
              <dt>GPS points</dt>
              <dd>{route.length}</dd>
            </dl>
          )}
        </div>
      </div>
    </div>
  );
}
