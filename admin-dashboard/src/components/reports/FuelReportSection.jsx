import { useEffect, useMemo, useState, useCallback } from "react";
import { listFuelEntries } from "../../api/fuel";
import { currentMonthRange } from "../../utils/dateHelpers";
import { downloadCsv } from "../../utils/csvExport";
import { groupFuelStatsByVehicle } from "../../utils/vehicleStats";
import { fuelStatusLabel, fuelStatusBadgeClass } from "../../utils/fuelStatus";
import StatCard from "./StatCard";

function formatDate(dateStr) {
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export default function FuelReportSection({ employees, vehicles }) {
  const defaultRange = currentMonthRange();
  const [from, setFrom] = useState(defaultRange.from);
  const [to, setTo] = useState(defaultRange.to);
  const [vehicleFilter, setVehicleFilter] = useState("all");
  const [employeeFilter, setEmployeeFilter] = useState("all");
  const [search, setSearch] = useState("");

  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const filters = { from, to };
      if (vehicleFilter !== "all") filters.vehicle = vehicleFilter;
      if (employeeFilter !== "all") filters.employee = employeeFilter;
      const data = await listFuelEntries(filters);
      setEntries(data);
    } catch (err) {
      setError(err.response?.data?.message || "Could not load fuel entries");
    } finally {
      setLoading(false);
    }
  }, [from, to, vehicleFilter, employeeFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) => {
      const haystack = `${e.employee?.name || ""} ${e.employee?.employeeCode || ""} ${e.vehicle?.vehicleNumber || ""}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [entries, search]);

  // Fleet-wide average mileage over the filtered set -- mirrors the same
  // approximation reportController.getFuelSummary uses (total distance
  // across a vehicle's fills / that vehicle's total litres, including the
  // first fill's litres which contributed no distance), just recomputed
  // client-side so it respects this report's arbitrary date range rather
  // than only a fixed calendar month.
  const summary = useMemo(() => {
    const totalLitres = filtered.reduce((sum, e) => sum + e.litres, 0);
    const totalAmount = filtered.reduce((sum, e) => sum + e.amount, 0);
    const flaggedCount = filtered.filter((e) => e.exceptions?.length > 0).length;

    const vehicleStats = groupFuelStatsByVehicle(filtered);
    let totalDistance = 0;
    let totalLitresForKmpl = 0;
    for (const s of vehicleStats.values()) {
      totalDistance += s.totalDistanceKm;
      totalLitresForKmpl += s.totalLitres;
    }
    const avgMileage = totalDistance > 0 && totalLitresForKmpl > 0 ? (totalDistance / totalLitresForKmpl).toFixed(2) : null;

    return { totalLitres, totalAmount, flaggedCount, avgMileage };
  }, [filtered]);

  function handleExport() {
    downloadCsv(
      `fuel-report_${from}_to_${to}.csv`,
      [
        { key: "name", label: "Employee Name" },
        { key: "code", label: "Employee Code" },
        { key: "vehicle", label: "Vehicle Number" },
        { key: "date", label: "Fuel Date" },
        { key: "litres", label: "Litres" },
        { key: "amount", label: "Amount" },
        { key: "odometer", label: "Odometer Reading" },
        { key: "status", label: "Status" },
      ],
      filtered.map((e) => ({
        name: e.employee?.name || "",
        code: e.employee?.employeeCode || "",
        vehicle: e.vehicle?.vehicleNumber || "",
        date: e.date,
        litres: e.litres,
        amount: e.amount,
        odometer: e.odometerReading,
        status: fuelStatusLabel(e.exceptions),
      }))
    );
  }

  return (
    <div>
      <div className="stat-grid" style={{ marginBottom: 16 }}>
        <StatCard label="Total Litres" value={`${summary.totalLitres.toFixed(2)} L`} />
        <StatCard label="Total Amount" value={`₹${summary.totalAmount.toFixed(2)}`} />
        <StatCard label="Average Mileage" value={summary.avgMileage ? `${summary.avgMileage} km/L` : "--"} />
        <StatCard label="Flagged Entries" value={summary.flaggedCount} tone={summary.flaggedCount > 0 ? "bad" : undefined} />
      </div>

      <div className="toolbar">
        <input
          className="search-input"
          placeholder="Search by employee name, code, or vehicle number..."
          aria-label="Search by employee name, code, or vehicle number"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
        <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
        <select value={vehicleFilter} onChange={(e) => setVehicleFilter(e.target.value)} aria-label="Filter by vehicle">
          <option value="all">All vehicles</option>
          {vehicles.map((v) => (
            <option key={v._id} value={v._id}>
              {v.vehicleNumber}
            </option>
          ))}
        </select>
        <select value={employeeFilter} onChange={(e) => setEmployeeFilter(e.target.value)} aria-label="Filter by employee">
          <option value="all">All employees</option>
          {employees.map((e) => (
            <option key={e._id} value={e._id}>
              {e.name} ({e.employeeCode})
            </option>
          ))}
        </select>
        <button type="button" className="btn btn-secondary" onClick={handleExport} disabled={filtered.length === 0}>
          Export CSV
        </button>
      </div>

      {error && <p className="error-text" style={{ marginBottom: 12 }}>{error}</p>}

      <div className="card table-wrap">
        {loading ? (
          <div className="empty-state">Loading fuel entries...</div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">No fuel entries match these filters.</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Vehicle</th>
                <th>Date</th>
                <th>Litres</th>
                <th>Amount</th>
                <th>Odometer</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((e) => (
                <tr key={e._id}>
                  <td>
                    <div style={{ fontWeight: 600, color: "var(--text-h)" }}>{e.employee?.name}</div>
                    <div className="text-muted" style={{ fontSize: 12 }}>{e.employee?.employeeCode}</div>
                  </td>
                  <td>{e.vehicle?.vehicleNumber}</td>
                  <td>{formatDate(e.date)}</td>
                  <td>{e.litres} L</td>
                  <td>₹{e.amount}</td>
                  <td>{e.odometerReading.toLocaleString()} km</td>
                  <td>
                    <span className={`badge ${fuelStatusBadgeClass(e.exceptions)}`}>{fuelStatusLabel(e.exceptions)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
