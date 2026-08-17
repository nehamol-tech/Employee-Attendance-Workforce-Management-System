import { useEffect, useState } from "react";
import { STATUS_META, relativeTime } from "../../utils/liveTrackingStatus";
import { reverseGeocode } from "../../utils/reverseGeocode";

const FILTERS = [
  { value: "all", label: "All" },
  { value: "working", label: "Working" },
  { value: "checked-in", label: "Checked In" },
  { value: "checked-out", label: "Checked Out" },
  { value: "offline", label: "Offline" },
  { value: "no-location", label: "No Location" },
];

export default function EmployeeListPanel({ employees, search, onSearchChange, filter, onFilterChange, selectedId, onSelect }) {
  return (
    <div className="map-sidebar-inner">
      <div className="map-sidebar-controls">
        <input
          className="search-input"
          placeholder="Search by name or code..."
          aria-label="Search employees by name or code"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
        />
        <select value={filter} onChange={(e) => onFilterChange(e.target.value)} aria-label="Filter by tracking status">
          {FILTERS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>
      </div>

      <div className="map-sidebar-list">
        {employees.length === 0 && (
          <p className="text-muted" style={{ padding: 12 }}>
            No employees match.
          </p>
        )}
        {employees.map((e) => (
          <EmployeeRow key={e.id} employee={e} selected={e.id === selectedId} onClick={() => onSelect(e.id)} />
        ))}
      </div>
    </div>
  );
}

function EmployeeRow({ employee, selected, onClick }) {
  const meta = STATUS_META[employee.status];
  const lat = employee.lastLocation?.lat;
  const lng = employee.lastLocation?.lng;

  const [address, setAddress] = useState(null);
  useEffect(() => {
    if (lat == null || lng == null) {
      setAddress(null);
      return;
    }
    let ignore = false;
    setAddress(null); // clear the previous row's address while this one resolves
    reverseGeocode(lat, lng).then((result) => {
      if (!ignore) setAddress(result);
    });
    return () => {
      ignore = true;
    };
  }, [lat, lng]);

  return (
    <button type="button" onClick={onClick} className={"map-row" + (selected ? " selected" : "")}>
      <span className="map-row-dot" style={{ background: meta.color }} />
      <span className="map-row-body">
        <span className="map-row-name">{employee.name}</span>
        {lat != null && lng != null && (
          <span className="map-row-meta map-row-address">{address || "Locating address..."}</span>
        )}
        <span className="map-row-meta">
          {employee.employeeCode}
          {employee.vehicleNumber ? ` · ${employee.vehicleNumber}` : ""}
        </span>
        <span className="map-row-meta">{relativeTime(employee.lastLocation?.recordedAt)}</span>
      </span>
      <span className={`badge ${meta.badgeClass}`}>{meta.label}</span>
    </button>
  );
}
