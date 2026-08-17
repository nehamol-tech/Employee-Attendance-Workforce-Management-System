import { useEffect, useMemo, useState, useCallback } from "react";
import { listRangeForEmployees } from "../../api/attendance";
import { currentMonthRange } from "../../utils/dateHelpers";
import { downloadCsv } from "../../utils/csvExport";

const STATUS_OPTIONS = [
  { value: "all", label: "All" },
  { value: "present", label: "Present" },
  { value: "half-day", label: "Half-day" },
  { value: "late", label: "Late" },
];

function formatDate(dateStr) {
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
function formatTime(iso) {
  if (!iso) return "--";
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}
function formatMinutes(mins) {
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return `${h}h ${m}m`;
}

// Only rows with a real attendance record can appear here -- "Absent" isn't
// a stored status (see the Attendance module), and reconstructing it across
// an arbitrary multi-day range would mean pulling the fleet report for every
// month the range touches just to filter a report row list. The daily
// Attendance page is the right place for a true present/absent/leave/holiday
// picture of a single day; this report is about the punch records themselves.
export default function AttendanceReportSection({ employees }) {
  const defaultRange = currentMonthRange();
  const [from, setFrom] = useState(defaultRange.from);
  const [to, setTo] = useState(defaultRange.to);
  const [employeeFilter, setEmployeeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const targetEmployees = employeeFilter === "all" ? employees : employees.filter((e) => e._id === employeeFilter);
      const data = await listRangeForEmployees(targetEmployees, from, to);
      setRows(data);
    } catch (err) {
      setError(err.response?.data?.message || "Could not load attendance records");
    } finally {
      setLoading(false);
    }
  }, [employees, employeeFilter, from, to]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter(({ record }) => {
        if (statusFilter === "present") return record.status === "present";
        if (statusFilter === "half-day") return record.status === "half-day";
        if (statusFilter === "late") return record.lateMinutes > 0;
        return true;
      })
      .filter(({ employee }) => {
        if (!q) return true;
        return `${employee.name} ${employee.employeeCode}`.toLowerCase().includes(q);
      })
      .sort((a, b) => b.record.date.localeCompare(a.record.date));
  }, [rows, statusFilter, search]);

  function handleExport() {
    downloadCsv(
      `attendance-report_${from}_to_${to}.csv`,
      [
        { key: "name", label: "Employee Name" },
        { key: "code", label: "Employee Code" },
        { key: "date", label: "Date" },
        { key: "checkIn", label: "Check-in Time" },
        { key: "checkOut", label: "Check-out Time" },
        { key: "workingHours", label: "Working Hours" },
        { key: "lateMinutes", label: "Late Minutes" },
        { key: "status", label: "Status" },
      ],
      filtered.map(({ employee, record }) => ({
        name: employee.name,
        code: employee.employeeCode,
        date: record.date,
        checkIn: record.punchIn?.time || "",
        checkOut: record.punchOut?.time || "",
        workingHours: record.punchOut ? (record.workingMinutes / 60).toFixed(2) : "",
        lateMinutes: record.lateMinutes,
        status: record.status,
      }))
    );
  }

  return (
    <div>
      <div className="toolbar">
        <input
          className="search-input"
          placeholder="Search by employee name or code..."
          aria-label="Search by employee name or code"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
        <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
        <select value={employeeFilter} onChange={(e) => setEmployeeFilter(e.target.value)} aria-label="Filter by employee">
          <option value="all">All employees</option>
          {employees.map((e) => (
            <option key={e._id} value={e._id}>
              {e.name} ({e.employeeCode})
            </option>
          ))}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by attendance status">
          {STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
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
          <div className="empty-state">Loading attendance records...</div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">No attendance records match these filters.</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Date</th>
                <th>Check-in</th>
                <th>Check-out</th>
                <th>Working hours</th>
                <th>Late</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(({ employee, record }) => (
                <tr key={record._id}>
                  <td>
                    <div style={{ fontWeight: 600, color: "var(--text-h)" }}>{employee.name}</div>
                    <div className="text-muted" style={{ fontSize: 12 }}>{employee.employeeCode}</div>
                  </td>
                  <td>{formatDate(record.date)}</td>
                  <td>{formatTime(record.punchIn?.time)}</td>
                  <td>{formatTime(record.punchOut?.time)}</td>
                  <td>{record.punchOut ? formatMinutes(record.workingMinutes) : "In progress"}</td>
                  <td>{record.lateMinutes > 0 ? formatMinutes(record.lateMinutes) : "--"}</td>
                  <td>
                    <span className={`badge ${record.status === "present" ? "badge-live" : "badge-stale"}`}>
                      {record.status === "present" ? "Present" : "Half-day"}
                    </span>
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
