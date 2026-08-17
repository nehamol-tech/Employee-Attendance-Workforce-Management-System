import { useEffect, useMemo, useState, useCallback } from "react";
import { listFuelEntries } from "../api/fuel";
import { listVehicles } from "../api/vehicles";
import FuelDetailModal from "../components/fuel/FuelDetailModal";
import { fuelStatusLabel, fuelStatusBadgeClass } from "../utils/fuelStatus";

function formatDate(dateStr) {
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export default function FuelTrackingPage() {
  const [entries, setEntries] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [vehicleFilter, setVehicleFilter] = useState("all");
  const [selectedEntry, setSelectedEntry] = useState(null);

  useEffect(() => {
    listVehicles()
      .then(setVehicles)
      .catch(() => {}); // non-fatal -- the filter dropdown just stays empty
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const filters = {};
      if (dateFilter) {
        filters.from = dateFilter;
        filters.to = dateFilter;
      }
      if (vehicleFilter !== "all") filters.vehicle = vehicleFilter;
      const data = await listFuelEntries(filters);
      setEntries(data);
    } catch (err) {
      setError(err.response?.data?.message || "Could not load fuel entries");
    } finally {
      setLoading(false);
    }
  }, [dateFilter, vehicleFilter]);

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

  const vehicleForModal = selectedEntry ? vehicles.find((v) => v._id === selectedEntry.vehicle?._id) : null;

  return (
    <>
      <div className="topbar">
        <h1 style={{ fontSize: 16 }}>Fuel Tracking</h1>
      </div>

      <div className="page-content">
        <div className="toolbar">
          <input
            className="search-input"
            placeholder="Search by employee name, code, or vehicle number..."
            aria-label="Search by employee name, code, or vehicle number"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} aria-label="Filter by date" />
          {dateFilter && (
            <button type="button" className="btn-link" onClick={() => setDateFilter("")}>
              Clear date
            </button>
          )}
          <select value={vehicleFilter} onChange={(e) => setVehicleFilter(e.target.value)} aria-label="Filter by vehicle">
            <option value="all">All vehicles</option>
            {vehicles.map((v) => (
              <option key={v._id} value={v._id}>
                {v.vehicleNumber}
              </option>
            ))}
          </select>
        </div>

        {error && <p className="error-text" style={{ marginBottom: 12 }}>{error}</p>}

        <div className="card table-wrap">
          {loading ? (
            <div className="empty-state">Loading fuel entries...</div>
          ) : filtered.length === 0 ? (
            <div className="empty-state">
              {entries.length === 0 ? "No fuel entries match these filters." : "No entries match your search."}
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Vehicle</th>
                  <th>Date</th>
                  <th>Quantity</th>
                  <th>Amount</th>
                  <th>Odometer</th>
                  <th>Status</th>
                  <th>Receipt</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((e) => (
                  <tr
                    key={e._id}
                    className="clickable-row"
                    onClick={() => setSelectedEntry(e)}
                    tabIndex={0}
                    role="button"
                    aria-label={`View fuel entry detail for ${e.employee?.name || "employee"}`}
                    onKeyDown={(ev) => {
                      if (ev.key === "Enter" || ev.key === " ") {
                        ev.preventDefault();
                        setSelectedEntry(e);
                      }
                    }}
                  >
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
                    <td>{e.billPhotoUrl ? "📷" : <span className="text-muted">--</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {selectedEntry && (
        <FuelDetailModal entry={selectedEntry} vehicle={vehicleForModal} onClose={() => setSelectedEntry(null)} />
      )}
    </>
  );
}
