import { useEffect, useMemo, useState } from "react";
import { listFuelEntries } from "../../api/fuel";
import { groupFuelStatsByVehicle, latestOdometerByVehicle, assignedEmployeesFor } from "../../utils/vehicleStats";
import { downloadCsv } from "../../utils/csvExport";

function formatDate(dateLike) {
  if (!dateLike) return "--";
  return new Date(dateLike).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

// All-time per vehicle -- unlike Attendance/Fuel Report, none of this
// section's fields (latest odometer, assigned employee, total fuel cost)
// are naturally date-scoped, so there's no date range filter here.
export default function VehicleReportSection({ employees, vehicles }) {
  const [fuelEntries, setFuelEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await listFuelEntries();
        setFuelEntries(data);
      } catch (err) {
        setError(err.response?.data?.message || "Could not load fuel entries");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const vehicleStats = useMemo(() => groupFuelStatsByVehicle(fuelEntries), [fuelEntries]);
  const odometerByVehicle = useMemo(() => latestOdometerByVehicle(fuelEntries), [fuelEntries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return vehicles;
    return vehicles.filter((v) => `${v.vehicleNumber} ${v.model || ""}`.toLowerCase().includes(q));
  }, [vehicles, search]);

  function handleExport() {
    downloadCsv(
      "vehicle-report.csv",
      [
        { key: "vehicleNumber", label: "Vehicle Number" },
        { key: "model", label: "Model" },
        { key: "type", label: "Type" },
        { key: "status", label: "Status" },
        { key: "assignedTo", label: "Assigned Employee" },
        { key: "latestOdometer", label: "Latest Odometer (km)" },
        { key: "totalLitres", label: "Total Litres" },
        { key: "totalFuelCost", label: "Total Fuel Cost" },
        { key: "avgKmpl", label: "Avg Mileage (km/L)" },
      ],
      filtered.map((v) => {
        const stats = vehicleStats.get(v._id);
        const odo = odometerByVehicle.get(v._id);
        const assignees = assignedEmployeesFor(v._id, employees);
        return {
          vehicleNumber: v.vehicleNumber,
          model: v.model || "",
          type: v.type,
          status: v.status,
          assignedTo: assignees.map((a) => `${a.name} (${a.employeeCode})`).join("; "),
          latestOdometer: odo ? odo.reading : "",
          totalLitres: stats ? stats.totalLitres : 0,
          totalFuelCost: stats ? stats.totalAmount : 0,
          avgKmpl: stats?.avgKmpl ?? "",
        };
      })
    );
  }

  return (
    <div>
      <div className="toolbar">
        <input
          className="search-input"
          placeholder="Search by vehicle number or model..."
          aria-label="Search vehicles by number or model"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button type="button" className="btn btn-secondary" onClick={handleExport} disabled={filtered.length === 0}>
          Export CSV
        </button>
      </div>

      {error && <p className="error-text" style={{ marginBottom: 12 }}>{error}</p>}

      <div className="card table-wrap">
        {loading ? (
          <div className="empty-state">Loading vehicle report...</div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">No vehicles match your search.</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Vehicle</th>
                <th>Status</th>
                <th>Assigned employee</th>
                <th>Latest odometer</th>
                <th>Fuel consumption</th>
                <th>Avg mileage</th>
                <th>Total fuel cost</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((v) => {
                const stats = vehicleStats.get(v._id);
                const odo = odometerByVehicle.get(v._id);
                const assignees = assignedEmployeesFor(v._id, employees);
                return (
                  <tr key={v._id}>
                    <td>
                      <div style={{ fontWeight: 600, color: "var(--text-h)" }}>{v.vehicleNumber}</div>
                      <div className="text-muted" style={{ fontSize: 12 }}>
                        {v.model ? `${v.model} · ` : ""}
                        {v.type}
                      </div>
                    </td>
                    <td>
                      <span className={`badge ${v.status === "active" ? "badge-live" : "badge-none"}`}>
                        {v.status === "active" ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td>
                      {assignees.length === 0 ? (
                        <span className="text-muted">Unassigned</span>
                      ) : (
                        assignees.map((a) => a.name).join(", ")
                      )}
                    </td>
                    <td>
                      {odo ? (
                        <>
                          {odo.reading.toLocaleString()} km
                          <div className="text-muted" style={{ fontSize: 12 }}>as of {formatDate(odo.at)}</div>
                        </>
                      ) : (
                        <span className="text-muted">No fuel entries</span>
                      )}
                    </td>
                    <td>{stats ? `${stats.totalLitres.toFixed(2)} L (${stats.fills} fills)` : <span className="text-muted">--</span>}</td>
                    <td>{stats?.avgKmpl ? `${stats.avgKmpl} km/L` : <span className="text-muted">--</span>}</td>
                    <td>{stats ? `₹${stats.totalAmount.toFixed(2)}` : <span className="text-muted">--</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
