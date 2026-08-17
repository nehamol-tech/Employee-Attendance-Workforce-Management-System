import { useEffect, useMemo, useState, useCallback } from "react";
import { listVehicles, updateVehicle, deleteVehicle } from "../api/vehicles";
import { listEmployees } from "../api/employees";
import { listFuelEntries } from "../api/fuel";
import VehicleFormModal from "../components/vehicles/VehicleFormModal";
import ConfirmDialog from "../components/ConfirmDialog";
import { assignedEmployeesFor, latestOdometerByVehicle } from "../utils/vehicleStats";

function formatDate(dateLike) {
  if (!dateLike) return "--";
  return new Date(dateLike).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export default function VehicleManagementPage() {
  const [vehicles, setVehicles] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [fuelEntries, setFuelEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [formModal, setFormModal] = useState(null); // { mode, vehicle? }
  const [confirmAction, setConfirmAction] = useState(null); // { vehicle }
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [toast, setToast] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [vehicleList, employeeList, fuelList] = await Promise.all([listVehicles(), listEmployees(), listFuelEntries()]);
      setVehicles(vehicleList);
      setEmployees(employeeList);
      setFuelEntries(fuelList);
    } catch (err) {
      setError(err.response?.data?.message || "Could not load vehicles");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const odometerByVehicle = useMemo(() => latestOdometerByVehicle(fuelEntries), [fuelEntries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vehicles.filter((v) => {
      if (statusFilter !== "all" && v.status !== statusFilter) return false;
      if (q) {
        const haystack = `${v.vehicleNumber} ${v.model || ""}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [vehicles, search, statusFilter]);

  function handleCreated() {
    setFormModal(null);
    load();
    setToast("Vehicle added");
  }

  function handleUpdated(updated) {
    setFormModal(null);
    setVehicles((prev) => prev.map((v) => (v._id === updated._id ? updated : v)));
    setToast("Vehicle updated");
  }

  async function confirmToggleStatus(vehicle) {
    const nextStatus = vehicle.status === "active" ? "inactive" : "active";
    setActionLoading(true);
    setActionError(null);
    try {
      const updated = await updateVehicle(vehicle._id, { status: nextStatus });
      setVehicles((prev) => prev.map((v) => (v._id === updated._id ? updated : v)));
      setConfirmAction(null);
      setToast(`${vehicle.vehicleNumber} ${nextStatus === "active" ? "activated" : "deactivated"}`);
    } catch (err) {
      setActionError(err.response?.data?.message || "Could not update status");
    } finally {
      setActionLoading(false);
    }
  }

  async function confirmDelete(vehicle) {
    setActionLoading(true);
    setActionError(null);
    try {
      await deleteVehicle(vehicle._id);
      setVehicles((prev) => prev.filter((v) => v._id !== vehicle._id));
      setConfirmAction(null);
      setToast(`${vehicle.vehicleNumber} deleted`);
    } catch (err) {
      setActionError(err.response?.data?.message || "Could not delete vehicle");
    } finally {
      setActionLoading(false);
    }
  }

  function runConfirm() {
    if (!confirmAction) return;
    if (confirmAction.type === "delete") return confirmDelete(confirmAction.vehicle);
    return confirmToggleStatus(confirmAction.vehicle);
  }

  return (
    <>
      <div className="topbar">
        <h1 style={{ fontSize: 16 }}>Vehicles</h1>
        <button className="btn" onClick={() => setFormModal({ mode: "create" })}>
          + Add Vehicle
        </button>
      </div>

      <div className="page-content">
        <div className="toolbar">
          <input
            className="search-input"
            placeholder="Search by vehicle number or model..."
            aria-label="Search vehicles by number or model"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status">
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>

        {toast && <div className="toast">{toast}</div>}
        {error && <p className="error-text" style={{ marginBottom: 12 }}>{error}</p>}

        <div className="card table-wrap">
          {loading ? (
            <div className="empty-state">Loading vehicles...</div>
          ) : filtered.length === 0 ? (
            <div className="empty-state">
              {vehicles.length === 0 ? "No vehicles yet. Add your first vehicle to get started." : "No vehicles match your filters."}
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Vehicle number</th>
                  <th>Model</th>
                  <th>Type</th>
                  <th>Assigned employee</th>
                  <th>Odometer</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((v) => {
                  const assignees = assignedEmployeesFor(v._id, employees);
                  const odo = odometerByVehicle.get(v._id);
                  return (
                    <tr key={v._id}>
                      <td>{v.vehicleNumber}</td>
                      <td>{v.model || <span className="text-muted">--</span>}</td>
                      <td>{v.type[0].toUpperCase() + v.type.slice(1)}</td>
                      <td>
                        {assignees.length === 0 ? (
                          <span className="text-muted">Unassigned</span>
                        ) : assignees.length === 1 ? (
                          <>
                            {assignees[0].name}
                            <div className="text-muted" style={{ fontSize: 12 }}>{assignees[0].employeeCode}</div>
                          </>
                        ) : (
                          <span
                            className="badge badge-danger"
                            title={assignees.map((a) => `${a.name} (${a.employeeCode})`).join(", ")}
                          >
                            {assignees.length} employees (conflict)
                          </span>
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
                      <td>
                        <span className={`badge ${v.status === "active" ? "badge-live" : "badge-none"}`}>
                          {v.status === "active" ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td>{formatDate(v.createdAt)}</td>
                      <td>
                        <div className="row-actions">
                          <button className="btn-link" onClick={() => setFormModal({ mode: "edit", vehicle: v })}>
                            Edit
                          </button>
                          <button
                            className={`btn-link ${v.status === "active" ? "btn-link-danger" : ""}`}
                            onClick={() => setConfirmAction({ type: "toggle-status", vehicle: v })}
                          >
                            {v.status === "active" ? "Deactivate" : "Activate"}
                          </button>
                          <button
                            className="btn-link btn-link-danger"
                            onClick={() => setConfirmAction({ type: "delete", vehicle: v })}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {formModal && (
        <VehicleFormModal
          mode={formModal.mode}
          vehicle={formModal.vehicle}
          onClose={() => setFormModal(null)}
          onCreated={handleCreated}
          onUpdated={handleUpdated}
        />
      )}

      {confirmAction && (
        <ConfirmDialog
          title={
            confirmAction.type === "delete"
              ? "Delete vehicle"
              : confirmAction.vehicle.status === "active"
                ? "Deactivate vehicle"
                : "Activate vehicle"
          }
          message={
            confirmAction.type === "delete"
              ? `Permanently delete ${confirmAction.vehicle.vehicleNumber}? This can't be undone. Blocked if it has any fuel entries on record -- use Deactivate instead for a retired vehicle with history.`
              : confirmAction.vehicle.status === "active"
                ? `Deactivate ${confirmAction.vehicle.vehicleNumber}? It will no longer be selectable as a new employee assignment.`
                : `Reactivate ${confirmAction.vehicle.vehicleNumber}?`
          }
          confirmLabel={
            confirmAction.type === "delete" ? "Delete permanently" : confirmAction.vehicle.status === "active" ? "Deactivate" : "Activate"
          }
          danger={confirmAction.type === "delete" || confirmAction.vehicle.status === "active"}
          loading={actionLoading}
          error={actionError}
          onConfirm={runConfirm}
          onClose={() => {
            setConfirmAction(null);
            setActionError(null);
          }}
        />
      )}
    </>
  );
}
