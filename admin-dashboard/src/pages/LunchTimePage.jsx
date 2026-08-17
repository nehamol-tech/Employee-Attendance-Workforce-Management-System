import { useEffect, useMemo, useState, useCallback } from "react";
import { listEmployees } from "../api/employees";
import { listLunchRecordsByDate } from "../api/lunch";
import LunchRecordFormModal from "../components/lunch/LunchRecordFormModal";
import { todayStr } from "../utils/dateHelpers";

function formatTime(iso) {
  if (!iso) return "--";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

function formatDuration(mins) {
  if (mins == null) return "--";
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export default function LunchTimePage() {
  const [employees, setEmployees] = useState([]);
  const [employeesLoading, setEmployeesLoading] = useState(true);
  const [recordsByEmployee, setRecordsByEmployee] = useState(new Map());
  const [recordsLoading, setRecordsLoading] = useState(true);
  const [error, setError] = useState(null);

  const [date, setDate] = useState(todayStr());
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null); // { employee, record }
  const [toast, setToast] = useState(null);

  useEffect(() => {
    (async () => {
      setEmployeesLoading(true);
      try {
        const list = await listEmployees();
        setEmployees(list.filter((e) => e.role === "employee"));
      } catch (err) {
        setError(err.response?.data?.message || "Could not load employees");
      } finally {
        setEmployeesLoading(false);
      }
    })();
  }, []);

  const loadDay = useCallback(async (targetDate) => {
    setRecordsLoading(true);
    setError(null);
    try {
      const records = await listLunchRecordsByDate(targetDate);
      setRecordsByEmployee(new Map(records.map((r) => [r.employee, r])));
    } catch (err) {
      setError(err.response?.data?.message || "Could not load lunch records for this date");
    } finally {
      setRecordsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDay(date);
  }, [date, loadDay]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees
      .filter((e) => !q || `${e.name} ${e.employeeCode}`.toLowerCase().includes(q))
      .map((e) => ({ employee: e, record: recordsByEmployee.get(e._id) || null }));
  }, [employees, search, recordsByEmployee]);

  const loading = employeesLoading || recordsLoading;

  function handleSaved(saved) {
    setRecordsByEmployee((prev) => {
      const next = new Map(prev);
      next.set(saved.employee, saved);
      return next;
    });
    setEditing(null);
    setToast("Lunch record saved");
  }

  return (
    <>
      <div className="topbar">
        <h1 style={{ fontSize: 16 }}>Lunch Time</h1>
      </div>

      <div className="page-content">
        <div className="toolbar">
          <input
            className="search-input"
            placeholder="Search by employee name or code..."
            aria-label="Search employees by name or code"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <input type="date" value={date} max={todayStr()} onChange={(e) => setDate(e.target.value)} aria-label="Select date" />
        </div>

        {toast && <div className="toast">{toast}</div>}
        {error && <p className="error-text" style={{ marginBottom: 12 }}>{error}</p>}

        <div className="card table-wrap">
          {loading ? (
            <div className="empty-state">Loading lunch records...</div>
          ) : rows.length === 0 ? (
            <div className="empty-state">
              {employees.length === 0 ? "No employees yet." : "No employees match your search."}
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Lunch Out</th>
                  <th>Lunch In</th>
                  <th>Duration</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ employee, record }) => (
                  <tr key={employee._id}>
                    <td>
                      <div style={{ fontWeight: 600, color: "var(--text-h)" }}>{employee.name}</div>
                      <div className="text-muted" style={{ fontSize: 12 }}>{employee.employeeCode}</div>
                    </td>
                    <td>{formatTime(record?.lunchOut)}</td>
                    <td>{formatTime(record?.lunchIn)}</td>
                    <td>{formatDuration(record?.durationMinutes)}</td>
                    <td>
                      <button className="btn-link" onClick={() => setEditing({ employee, record })}>
                        {record ? "Edit" : "Add"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {editing && (
        <LunchRecordFormModal
          employee={editing.employee}
          date={date}
          record={editing.record}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
        />
      )}
    </>
  );
}
