import { useEffect, useMemo, useState, useCallback } from "react";
import { listOfficeLocations, updateOfficeLocation, deleteOfficeLocation } from "../api/officeLocations";
import OfficeLocationFormModal from "../components/officeLocations/OfficeLocationFormModal";
import ConfirmDialog from "../components/ConfirmDialog";

function formatDate(dateLike) {
  if (!dateLike) return "--";
  return new Date(dateLike).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export default function OfficeLocationsPage() {
  const [officeLocations, setOfficeLocations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [formModal, setFormModal] = useState(null); // { mode, officeLocation? }
  const [confirmAction, setConfirmAction] = useState(null); // { officeLocation }
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [toast, setToast] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listOfficeLocations();
      setOfficeLocations(data);
    } catch (err) {
      setError(err.response?.data?.message || "Could not load office locations");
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return officeLocations.filter((o) => {
      if (statusFilter === "active" && !o.isActive) return false;
      if (statusFilter === "inactive" && o.isActive) return false;
      if (q) {
        const haystack = `${o.name} ${o.address || ""}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [officeLocations, search, statusFilter]);

  function handleCreated() {
    setFormModal(null);
    load();
    setToast("Office location added");
  }

  function handleUpdated(updated) {
    setFormModal(null);
    setOfficeLocations((prev) => prev.map((o) => (o._id === updated._id ? updated : o)));
    setToast("Office location updated");
  }

  async function confirmToggleStatus(officeLocation) {
    const nextActive = !officeLocation.isActive;
    setActionLoading(true);
    setActionError(null);
    try {
      const updated = await updateOfficeLocation(officeLocation._id, { isActive: nextActive });
      setOfficeLocations((prev) => prev.map((o) => (o._id === updated._id ? updated : o)));
      setConfirmAction(null);
      setToast(`${officeLocation.name} ${nextActive ? "activated" : "deactivated"}`);
    } catch (err) {
      setActionError(err.response?.data?.message || "Could not update status");
    } finally {
      setActionLoading(false);
    }
  }

  async function confirmDelete(officeLocation) {
    setActionLoading(true);
    setActionError(null);
    try {
      await deleteOfficeLocation(officeLocation._id);
      setOfficeLocations((prev) => prev.filter((o) => o._id !== officeLocation._id));
      setConfirmAction(null);
      setToast(`${officeLocation.name} deleted`);
    } catch (err) {
      setActionError(err.response?.data?.message || "Could not delete office location");
    } finally {
      setActionLoading(false);
    }
  }

  function runConfirm() {
    if (!confirmAction) return;
    if (confirmAction.type === "delete") return confirmDelete(confirmAction.officeLocation);
    return confirmToggleStatus(confirmAction.officeLocation);
  }

  return (
    <>
      <div className="topbar">
        <h1 style={{ fontSize: 16 }}>Office Locations</h1>
        <button className="btn" onClick={() => setFormModal({ mode: "create" })}>
          + Add Office Location
        </button>
      </div>

      <div className="page-content">
        <div className="toolbar">
          <input
            className="search-input"
            placeholder="Search by name or address..."
            aria-label="Search office locations by name or address"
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
            <div className="empty-state">Loading office locations...</div>
          ) : filtered.length === 0 ? (
            <div className="empty-state">
              {officeLocations.length === 0
                ? "No office locations yet. Add one so attendance can be geofence-checked."
                : "No office locations match your filters."}
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Address</th>
                  <th>Coordinates</th>
                  <th>Radius</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((o) => (
                  <tr key={o._id}>
                    <td>{o.name}</td>
                    <td>{o.address || <span className="text-muted">--</span>}</td>
                    <td>
                      {o.latitude.toFixed(5)}, {o.longitude.toFixed(5)}
                    </td>
                    <td>{o.radiusMeters} m</td>
                    <td>
                      <span className={`badge ${o.isActive ? "badge-live" : "badge-none"}`}>
                        {o.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td>{formatDate(o.createdAt)}</td>
                    <td>
                      <div className="row-actions">
                        <button className="btn-link" onClick={() => setFormModal({ mode: "edit", officeLocation: o })}>
                          Edit
                        </button>
                        <button
                          className={`btn-link ${o.isActive ? "btn-link-danger" : ""}`}
                          onClick={() => setConfirmAction({ type: "toggle-status", officeLocation: o })}
                        >
                          {o.isActive ? "Deactivate" : "Activate"}
                        </button>
                        <button
                          className="btn-link btn-link-danger"
                          onClick={() => setConfirmAction({ type: "delete", officeLocation: o })}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {formModal && (
        <OfficeLocationFormModal
          mode={formModal.mode}
          officeLocation={formModal.officeLocation}
          onClose={() => setFormModal(null)}
          onCreated={handleCreated}
          onUpdated={handleUpdated}
        />
      )}

      {confirmAction && (
        <ConfirmDialog
          title={
            confirmAction.type === "delete"
              ? "Delete office location"
              : confirmAction.officeLocation.isActive
                ? "Deactivate office location"
                : "Activate office location"
          }
          message={
            confirmAction.type === "delete"
              ? `Permanently delete ${confirmAction.officeLocation.name}? This can't be undone. Past attendance records aren't affected.`
              : confirmAction.officeLocation.isActive
                ? `Deactivate ${confirmAction.officeLocation.name}? It will no longer be used to validate attendance.`
                : `Reactivate ${confirmAction.officeLocation.name}?`
          }
          confirmLabel={
            confirmAction.type === "delete" ? "Delete permanently" : confirmAction.officeLocation.isActive ? "Deactivate" : "Activate"
          }
          danger={confirmAction.type === "delete" || confirmAction.officeLocation.isActive}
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
