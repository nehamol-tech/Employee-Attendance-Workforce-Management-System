import { useEffect, useMemo, useState, useCallback } from "react";
import { listEmployees, resetDevice, resetPin, updateEmployee, deleteEmployee } from "../api/employees";
import { listVehicles } from "../api/vehicles";
import { assetUrl } from "../api/client";
import EmployeeFormModal from "../components/employees/EmployeeFormModal";
import CredentialsModal from "../components/employees/CredentialsModal";
import ConfirmDialog from "../components/ConfirmDialog";

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function formatWeeklyOff(days) {
  if (!days || days.length === 0) return "None";
  return [...days].sort().map((d) => WEEKDAY_LABELS[d]).join(", ");
}

export default function EmployeesPage() {
  const [employees, setEmployees] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [vehicleFilter, setVehicleFilter] = useState("all");

  const [formModal, setFormModal] = useState(null); // { mode: 'create' | 'edit', employee? }
  const [credentials, setCredentials] = useState(null); // { title, name, employeeCode, pin }
  const [confirmAction, setConfirmAction] = useState(null); // { type, employee }
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [toast, setToast] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [employeeList, vehicleList] = await Promise.all([listEmployees(), listVehicles()]);
      setEmployees(employeeList.filter((e) => e.role === "employee"));
      setVehicles(vehicleList);
    } catch (err) {
      setError(err.response?.data?.message || "Could not load employees");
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
    return employees.filter((e) => {
      if (statusFilter !== "all" && e.status !== statusFilter) return false;
      if (vehicleFilter === "assigned" && !e.assignedVehicle) return false;
      if (vehicleFilter === "unassigned" && e.assignedVehicle) return false;
      if (q) {
        const haystack = `${e.employeeCode} ${e.name} ${e.phone} ${e.email || ""}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [employees, search, statusFilter, vehicleFilter]);

  function handleCreated(result) {
    setFormModal(null);
    load(); // refetch so the new row has its populated vehicle, weeklyOffDays, etc.
    setCredentials({
      title: "Employee created",
      name: result.employee.name,
      employeeCode: result.firstLoginCredentials.employeeCode,
      pin: result.firstLoginCredentials.pin,
    });
  }

  function handleUpdated(updated) {
    setFormModal(null);
    setEmployees((prev) => prev.map((e) => (e._id === updated._id ? updated : e)));
    setToast("Employee updated");
  }

  async function confirmResetPin(employee) {
    setActionLoading(true);
    setActionError(null);
    try {
      const { newPin } = await resetPin(employee._id);
      setConfirmAction(null);
      setCredentials({ title: "PIN reset", name: employee.name, pin: newPin });
    } catch (err) {
      setActionError(err.response?.data?.message || "Could not reset PIN");
    } finally {
      setActionLoading(false);
    }
  }

  async function confirmResetDevice(employee) {
    setActionLoading(true);
    setActionError(null);
    try {
      await resetDevice(employee._id);
      setConfirmAction(null);
      setToast(`Device binding cleared for ${employee.name}`);
    } catch (err) {
      setActionError(err.response?.data?.message || "Could not reset device");
    } finally {
      setActionLoading(false);
    }
  }

  async function confirmToggleStatus(employee) {
    const nextStatus = employee.status === "active" ? "inactive" : "active";
    setActionLoading(true);
    setActionError(null);
    try {
      const updated = await updateEmployee(employee._id, { status: nextStatus });
      setEmployees((prev) => prev.map((e) => (e._id === updated._id ? updated : e)));
      setConfirmAction(null);
      setToast(`${employee.name} ${nextStatus === "active" ? "activated" : "deactivated"}`);
    } catch (err) {
      setActionError(err.response?.data?.message || "Could not update status");
    } finally {
      setActionLoading(false);
    }
  }

  async function confirmDelete(employee) {
    setActionLoading(true);
    setActionError(null);
    try {
      await deleteEmployee(employee._id);
      setEmployees((prev) => prev.filter((e) => e._id !== employee._id));
      setConfirmAction(null);
      setToast(`${employee.name} and all their records have been deleted`);
    } catch (err) {
      setActionError(err.response?.data?.message || "Could not delete employee");
    } finally {
      setActionLoading(false);
    }
  }

  function runConfirm() {
    if (!confirmAction) return;
    if (confirmAction.type === "reset-pin") return confirmResetPin(confirmAction.employee);
    if (confirmAction.type === "reset-device") return confirmResetDevice(confirmAction.employee);
    if (confirmAction.type === "toggle-status") return confirmToggleStatus(confirmAction.employee);
    if (confirmAction.type === "delete") return confirmDelete(confirmAction.employee);
  }

  return (
    <>
      <div className="topbar">
        <h1 style={{ fontSize: 16 }}>Employees</h1>
        <button className="btn" onClick={() => setFormModal({ mode: "create" })}>
          + Add Employee
        </button>
      </div>

      <div className="page-content">
        <div className="toolbar">
          <input
            className="search-input"
            placeholder="Search by name, code, or phone..."
            aria-label="Search employees by name, code, or phone"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status">
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          <select value={vehicleFilter} onChange={(e) => setVehicleFilter(e.target.value)} aria-label="Filter by vehicle assignment">
            <option value="all">All vehicles</option>
            <option value="assigned">Assigned</option>
            <option value="unassigned">Unassigned</option>
          </select>
        </div>

        {toast && <div className="toast">{toast}</div>}
        {error && <p className="error-text" style={{ marginBottom: 12 }}>{error}</p>}

        <div className="card table-wrap">
          {loading ? (
            <div className="empty-state">Loading employees...</div>
          ) : filtered.length === 0 ? (
            <div className="empty-state">
              {employees.length === 0 ? "No employees yet. Add your first employee to get started." : "No employees match your filters."}
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Name</th>
                  <th>Phone</th>
                  <th>Vehicle</th>
                  <th>Weekly off</th>
                  <th>Status</th>
                  <th>Device</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((e) => (
                  <tr key={e._id}>
                    <td>{e.employeeCode}</td>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        {e.photoUrl && (
                          <img
                            src={assetUrl(e.photoUrl)}
                            alt=""
                            style={{ width: 28, height: 28, borderRadius: 6, objectFit: "cover", flexShrink: 0 }}
                          />
                        )}
                        <div>
                          <div>{e.name}</div>
                          {(e.designation || e.department) && (
                            <div className="text-muted" style={{ fontSize: 12 }}>
                              {[e.designation, e.department].filter(Boolean).join(" · ")}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td>{e.phone}</td>
                    <td>{e.assignedVehicle ? e.assignedVehicle.vehicleNumber : <span className="text-muted">Unassigned</span>}</td>
                    <td>{formatWeeklyOff(e.weeklyOffDays)}</td>
                    <td>
                      <span className={`badge ${e.status === "active" ? "badge-live" : "badge-none"}`}>
                        {e.status === "active" ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td>
                      {e.deviceId ? (
                        <span className="badge badge-live" title={e.deviceModel || ""}>Bound</span>
                      ) : (
                        <span className="badge badge-none">Not set</span>
                      )}
                    </td>
                    <td>
                      <div className="row-actions">
                        <button className="btn-link" onClick={() => setFormModal({ mode: "edit", employee: e })}>
                          Edit
                        </button>
                        <button className="btn-link" onClick={() => setConfirmAction({ type: "reset-pin", employee: e })}>
                          Reset PIN
                        </button>
                        <button
                          className="btn-link"
                          disabled={!e.deviceId}
                          onClick={() => setConfirmAction({ type: "reset-device", employee: e })}
                        >
                          Reset Device
                        </button>
                        <button
                          className={`btn-link ${e.status === "active" ? "btn-link-danger" : ""}`}
                          onClick={() => setConfirmAction({ type: "toggle-status", employee: e })}
                        >
                          {e.status === "active" ? "Deactivate" : "Activate"}
                        </button>
                        <button
                          className="btn-link btn-link-danger"
                          onClick={() => setConfirmAction({ type: "delete", employee: e })}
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
        <EmployeeFormModal
          mode={formModal.mode}
          employee={formModal.employee}
          vehicles={vehicles}
          employees={employees}
          onClose={() => setFormModal(null)}
          onCreated={handleCreated}
          onUpdated={handleUpdated}
        />
      )}

      {credentials && (
        <CredentialsModal
          title={credentials.title}
          name={credentials.name}
          employeeCode={credentials.employeeCode}
          pin={credentials.pin}
          onClose={() => setCredentials(null)}
        />
      )}

      {confirmAction && (
        <ConfirmDialog
          title={
            confirmAction.type === "reset-pin"
              ? "Reset PIN"
              : confirmAction.type === "reset-device"
                ? "Reset device binding"
                : confirmAction.type === "delete"
                  ? "Delete employee"
                  : confirmAction.employee.status === "active"
                    ? "Deactivate employee"
                    : "Activate employee"
          }
          message={
            confirmAction.type === "reset-pin"
              ? `Generate a new PIN for ${confirmAction.employee.name}? Their current PIN will stop working immediately.`
              : confirmAction.type === "reset-device"
                ? `Clear the device binding for ${confirmAction.employee.name}? They will be able to log in from a new phone.`
                : confirmAction.type === "delete"
                  ? `Permanently delete ${confirmAction.employee.name} (${confirmAction.employee.employeeCode})? This also deletes ALL of their attendance, leave, and fuel records. This cannot be undone. For a resigned employee whose history you need to keep, use Deactivate instead.`
                  : confirmAction.employee.status === "active"
                    ? `Deactivate ${confirmAction.employee.name}? They will no longer be able to log in or punch in/out.`
                    : `Reactivate ${confirmAction.employee.name}? They will be able to log in again.`
          }
          confirmLabel={
            confirmAction.type === "reset-pin"
              ? "Reset PIN"
              : confirmAction.type === "reset-device"
                ? "Reset device"
                : confirmAction.type === "delete"
                  ? "Delete permanently"
                  : confirmAction.employee.status === "active"
                    ? "Deactivate"
                    : "Activate"
          }
          danger={
            confirmAction.type === "reset-device" ||
            confirmAction.type === "delete" ||
            (confirmAction.type === "toggle-status" && confirmAction.employee.status === "active")
          }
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
