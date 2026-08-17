import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { listEmployees } from "../api/employees";
import { listVehicles } from "../api/vehicles";
import { getLiveLocations, getLocationHistory } from "../api/location";
import { listDayForEmployees } from "../api/attendance";
import { todayStr } from "../utils/dateHelpers";
import { trackingStatus } from "../utils/liveTrackingStatus";
import EmployeeListPanel from "../components/livemap/EmployeeListPanel";
import EmployeeDetailPanel from "../components/livemap/EmployeeDetailPanel";
import FleetMap from "../components/livemap/FleetMap";

const POLL_INTERVAL_MS = 20000; // within the required 15-30s window

function relativeRefreshLabel(date) {
  if (!date) return "";
  const secs = Math.round((Date.now() - date.getTime()) / 1000);
  if (secs < 5) return "just now";
  if (secs < 60) return `${secs}s ago`;
  return `${Math.round(secs / 60)}m ago`;
}

export default function LiveMapPage() {
  const [employees, setEmployees] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [bootLoading, setBootLoading] = useState(true);
  const [bootError, setBootError] = useState(null);

  const [liveLocations, setLiveLocations] = useState([]);
  const [attendanceByEmployee, setAttendanceByEmployee] = useState(new Map());
  const [pollError, setPollError] = useState(null);
  const [lastRefreshed, setLastRefreshed] = useState(null);
  const [, forceTick] = useState(0); // re-render periodically so "Last refreshed" stays live

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [selectedId, setSelectedId] = useState(null);
  const [selectedDate, setSelectedDate] = useState(todayStr());
  const [route, setRoute] = useState([]);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState(null);

  const pollRef = useRef(null);

  // Bootstrap: employee/vehicle rosters don't change every poll tick, so
  // they're fetched once, not re-fetched on every 20s refresh.
  useEffect(() => {
    (async () => {
      setBootLoading(true);
      setBootError(null);
      try {
        const [employeeList, vehicleList] = await Promise.all([listEmployees(), listVehicles()]);
        setEmployees(employeeList.filter((e) => e.role === "employee" && e.status === "active"));
        setVehicles(vehicleList);
      } catch (err) {
        setBootError(err.response?.data?.message || "Could not load employees/vehicles");
      } finally {
        setBootLoading(false);
      }
    })();
  }, []);

  const refreshLive = useCallback(async () => {
    if (employees.length === 0) return;
    try {
      const today = todayStr();
      const [locations, attendance] = await Promise.all([
        getLiveLocations(),
        listDayForEmployees(employees.map((e) => e._id), today),
      ]);
      setLiveLocations(locations);
      setAttendanceByEmployee(attendance);
      setPollError(null);
      setLastRefreshed(new Date());
    } catch (err) {
      setPollError(err.response?.data?.message || "Could not refresh live locations");
    }
  }, [employees]);

  useEffect(() => {
    if (bootLoading || employees.length === 0) return;
    refreshLive();
    pollRef.current = setInterval(refreshLive, POLL_INTERVAL_MS);
    return () => clearInterval(pollRef.current);
  }, [bootLoading, employees, refreshLive]);

  useEffect(() => {
    const t = setInterval(() => forceTick((n) => n + 1), 5000);
    return () => clearInterval(t);
  }, []);

  const enrichedEmployees = useMemo(() => {
    return liveLocations.map((loc) => {
      const employee = employees.find((e) => e._id === loc.id);
      const record = attendanceByEmployee.get(loc.id) || null;
      return {
        id: loc.id,
        employeeCode: loc.employeeCode,
        name: loc.name,
        vehicleNumber: loc.vehicle,
        vehicle: employee?.assignedVehicle || null,
        lastLocation: loc.lastLocation,
        attendanceRecord: record,
        status: trackingStatus(loc.lastLocation, record),
        currentOdometer: record?.punchOut?.odometerReading ?? record?.punchIn?.odometerReading ?? null,
      };
    });
  }, [liveLocations, employees, attendanceByEmployee]);

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedEmployees.filter((e) => {
      if (filter !== "all" && e.status !== filter) return false;
      if (q && !`${e.name} ${e.employeeCode}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [enrichedEmployees, search, filter]);

  const selected = enrichedEmployees.find((e) => e.id === selectedId) || null;
  const selectedVehicle = selected?.vehicle ? vehicles.find((v) => v._id === selected.vehicle._id) : null;

  useEffect(() => {
    if (!selectedId) return;
    // Guards against out-of-order responses: if the admin re-selects a
    // different employee (or date) before this request resolves, an older
    // response landing late must not overwrite the newer selection's route.
    let ignore = false;
    (async () => {
      setRouteLoading(true);
      setRouteError(null);
      try {
        const dayStart = new Date(`${selectedDate}T00:00:00`).toISOString();
        const dayEnd = new Date(`${selectedDate}T23:59:59`).toISOString();
        const pings = await getLocationHistory(selectedId, dayStart, dayEnd);
        if (!ignore) setRoute(pings);
      } catch (err) {
        if (!ignore) setRouteError(err.response?.data?.message || "Could not load route history");
      } finally {
        if (!ignore) setRouteLoading(false);
      }
    })();
    return () => {
      ignore = true;
    };
  }, [selectedId, selectedDate]);

  function selectEmployee(id) {
    setSelectedId(id);
    setSelectedDate(todayStr());
  }

  if (bootLoading) {
    return (
      <>
        <div className="topbar">
          <h1 style={{ fontSize: 16 }}>Live GPS Tracking</h1>
        </div>
        <div className="page-content">
          <div className="empty-state">Loading...</div>
        </div>
      </>
    );
  }

  if (bootError) {
    return (
      <>
        <div className="topbar">
          <h1 style={{ fontSize: 16 }}>Live GPS Tracking</h1>
        </div>
        <div className="page-content">
          <p className="error-text">{bootError}</p>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="topbar">
        <h1 style={{ fontSize: 16 }}>Live GPS Tracking</h1>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
            {pollError ? <span className="error-text">{pollError}</span> : `Last refreshed ${relativeRefreshLabel(lastRefreshed)}`}
          </span>
          <button type="button" className="btn btn-secondary" onClick={refreshLive}>
            Refresh
          </button>
        </div>
      </div>

      <div className="map-shell">
        <div className="map-sidebar">
          {employees.length === 0 ? (
            <div className="empty-state">No active employees yet.</div>
          ) : selected ? (
            <EmployeeDetailPanel
              employee={selected}
              vehicle={selectedVehicle}
              route={route}
              routeLoading={routeLoading}
              routeError={routeError}
              selectedDate={selectedDate}
              onDateChange={setSelectedDate}
              onBack={() => setSelectedId(null)}
            />
          ) : (
            <EmployeeListPanel
              employees={filteredEmployees}
              search={search}
              onSearchChange={setSearch}
              filter={filter}
              onFilterChange={setFilter}
              selectedId={selectedId}
              onSelect={selectEmployee}
            />
          )}
        </div>

        <FleetMap employees={enrichedEmployees} selectedId={selectedId} onSelect={selectEmployee} route={selected ? route : []} />
      </div>
    </>
  );
}
