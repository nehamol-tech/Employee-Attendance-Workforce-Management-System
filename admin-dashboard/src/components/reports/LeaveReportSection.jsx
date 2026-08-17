import { useEffect, useMemo, useState } from "react";
import { listLeaves } from "../../api/leaves";
import { currentMonthRange } from "../../utils/dateHelpers";
import { downloadCsv } from "../../utils/csvExport";
import { typeLabel, durationLabel, durationDays, referenceDate, statusBadgeClass } from "../../utils/leaveDuration";
import StatCard from "./StatCard";

function formatDate(dateStr) {
  if (!dateStr) return "--";
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export default function LeaveReportSection({ employees }) {
  const defaultRange = currentMonthRange();
  const [from, setFrom] = useState(defaultRange.from);
  const [to, setTo] = useState(defaultRange.to);
  const [employeeFilter, setEmployeeFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");

  const [leaves, setLeaves] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await listLeaves();
        setLeaves(data);
      } catch (err) {
        setError(err.response?.data?.message || "Could not load leave requests");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leaves.filter((l) => {
      const refDate = referenceDate(l);
      if (refDate && (refDate < from || refDate > to)) return false;
      if (employeeFilter !== "all" && l.employee?._id !== employeeFilter) return false;
      if (typeFilter !== "all" && l.type !== typeFilter) return false;
      if (statusFilter !== "all" && l.status !== statusFilter) return false;
      if (q) {
        const haystack = `${l.employee?.name || ""} ${l.employee?.employeeCode || ""}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [leaves, from, to, employeeFilter, typeFilter, statusFilter, search]);

  // Total leave *days* only counts type="leave" rows -- permission requests
  // are measured in minutes, not days, and mixing the two units wouldn't be
  // a meaningful sum (see utils/leaveDuration).
  const totalLeaveDays = useMemo(
    () => filtered.reduce((sum, l) => sum + (durationDays(l) || 0), 0),
    [filtered]
  );

  function handleExport() {
    downloadCsv(
      `leave-report_${from}_to_${to}.csv`,
      [
        { key: "name", label: "Employee Name" },
        { key: "code", label: "Employee Code" },
        { key: "type", label: "Leave Type" },
        { key: "status", label: "Status" },
        { key: "from", label: "From" },
        { key: "to", label: "To" },
        { key: "duration", label: "Duration" },
        { key: "reason", label: "Reason" },
      ],
      filtered.map((l) => ({
        name: l.employee?.name || "",
        code: l.employee?.employeeCode || "",
        type: typeLabel(l),
        status: l.status,
        from: l.type === "leave" ? l.fromDate : l.date,
        to: l.type === "leave" ? l.toDate : l.date,
        duration: durationLabel(l),
        reason: l.reason,
      }))
    );
  }

  return (
    <div>
      <div className="stat-grid" style={{ marginBottom: 16 }}>
        <StatCard label="Total Leave Days" value={totalLeaveDays} hint="Within the selected date range" />
        <StatCard label="Requests Matched" value={filtered.length} />
      </div>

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
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} aria-label="Filter by leave type">
          <option value="all">All types</option>
          <option value="leave">Leave</option>
          <option value="permission">Permission</option>
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status">
          <option value="all">All statuses</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
        <button type="button" className="btn btn-secondary" onClick={handleExport} disabled={filtered.length === 0}>
          Export CSV
        </button>
      </div>

      {error && <p className="error-text" style={{ marginBottom: 12 }}>{error}</p>}

      <div className="card table-wrap">
        {loading ? (
          <div className="empty-state">Loading leave requests...</div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">No leave requests match these filters.</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Type</th>
                <th>From</th>
                <th>To</th>
                <th>Duration</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((l) => (
                <tr key={l._id}>
                  <td>
                    <div style={{ fontWeight: 600, color: "var(--text-h)" }}>{l.employee?.name}</div>
                    <div className="text-muted" style={{ fontSize: 12 }}>{l.employee?.employeeCode}</div>
                  </td>
                  <td>{typeLabel(l)}</td>
                  <td>{formatDate(l.type === "leave" ? l.fromDate : l.date)}</td>
                  <td>{formatDate(l.type === "leave" ? l.toDate : l.date)}</td>
                  <td>{durationLabel(l)}</td>
                  <td>
                    <span className={`badge ${statusBadgeClass(l.status)}`}>{l.status[0].toUpperCase() + l.status.slice(1)}</span>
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
