import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import { listEmployees } from "../api/employees";
import { listDayForEmployees } from "../api/attendance";
import { getFleetReport } from "../api/reports";
import AttendanceDetailModal from "../components/attendance/AttendanceDetailModal";
import { BUCKET_LABELS, bucketBadgeClass } from "../utils/attendanceStatus";
import { todayStr } from "../utils/dateHelpers";

const STATUS_OPTIONS = [
  { value: "all", label: "All" },
  { value: "present", label: "Present" },
  { value: "late", label: "Late" },
  { value: "absent", label: "Absent" },
  { value: "checked-in", label: "Checked In" },
  { value: "checked-out", label: "Checked Out" },
];

function formatTime(iso) {
  if (!iso) return "--";
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function formatMinutes(mins) {
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return `${h}h ${m}m`;
}

function gpsLabel(punch) {
  if (!punch) return "--";
  return `${punch.lat.toFixed(4)}, ${punch.lng.toFixed(4)}`;
}

// A record exists <=> the employee punched in that day at all; the backend
// never stores an "absent" row (see attendanceService.deriveStatus, which
// only ever produces "present"/"half-day"). Absence, leave, holidays, and
// weekly offs are all *derived*, not stored -- sourced here from the fleet
// report (reused, not rebuilt) rather than reimplementing that classification.
function rowBucket(record, reportBucket) {
  if (record) return record.status; // "present" | "half-day"
  return reportBucket || null; // "absent" | "paid-leave" | ... | undefined while loading
}

function matchesStatusFilter(filter, record, bucket) {
  if (filter === "all") return true;
  if (filter === "present") return bucket === "present";
  if (filter === "late") return !!record && record.lateMinutes > 0;
  if (filter === "checked-in") return !!record && !record.punchOut;
  if (filter === "checked-out") return !!record && !!record.punchOut;
  if (filter === "absent") return !record && bucket === "absent";
  return true;
}

export default function AttendancePage() {
  const [employees, setEmployees] = useState([]);
  const [employeesLoading, setEmployeesLoading] = useState(true);
  const [recordsByEmployee, setRecordsByEmployee] = useState(new Map());
  const [recordsLoading, setRecordsLoading] = useState(true);
  const [error, setError] = useState(null);

  const [date, setDate] = useState(todayStr());
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedRow, setSelectedRow] = useState(null); // { employee, record, bucket }

  const fleetReportCache = useRef(new Map()); // "YYYY-M" -> reports array
  const [bucketByEmployee, setBucketByEmployee] = useState(new Map());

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

  const loadDay = useCallback(
    async (targetDate) => {
      if (employees.length === 0) return;
      setRecordsLoading(true);
      setError(null);
      try {
        const [year, month] = targetDate.split("-").map(Number);
        const cacheKey = `${year}-${month}`;

        const [records, reports] = await Promise.all([
          listDayForEmployees(
            employees.map((e) => e._id),
            targetDate
          ),
          fleetReportCache.current.has(cacheKey)
            ? Promise.resolve(fleetReportCache.current.get(cacheKey))
            : getFleetReport(year, month),
        ]);
        fleetReportCache.current.set(cacheKey, reports);

        const bucketMap = new Map();
        for (const r of reports) {
          const day = r.days.find((d) => d.date === targetDate);
          if (day) bucketMap.set(r.employee.id, day.bucket);
        }

        setRecordsByEmployee(records);
        setBucketByEmployee(bucketMap);
      } catch (err) {
        setError(err.response?.data?.message || "Could not load attendance for this date");
      } finally {
        setRecordsLoading(false);
      }
    },
    [employees]
  );

  useEffect(() => {
    if (!employeesLoading) loadDay(date);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [employeesLoading, employees, date]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees
      .filter((e) => {
        if (!q) return true;
        return `${e.name} ${e.employeeCode}`.toLowerCase().includes(q);
      })
      .map((e) => {
        const record = recordsByEmployee.get(e._id) || null;
        const bucket = rowBucket(record, bucketByEmployee.get(e._id));
        return { employee: e, record, bucket };
      })
      .filter((row) => matchesStatusFilter(statusFilter, row.record, row.bucket));
  }, [employees, search, statusFilter, recordsByEmployee, bucketByEmployee]);

  const loading = employeesLoading || recordsLoading;

  return (
    <>
      <div className="topbar">
        <h1 style={{ fontSize: 16 }}>Attendance</h1>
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
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by attendance status">
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>

        {error && <p className="error-text" style={{ marginBottom: 12 }}>{error}</p>}

        <div className="card table-wrap">
          {loading ? (
            <div className="empty-state">Loading attendance...</div>
          ) : rows.length === 0 ? (
            <div className="empty-state">
              {employees.length === 0 ? "No employees yet." : "No attendance records match your search/filter for this date."}
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Check-in</th>
                  <th>Check-out</th>
                  <th>Working hours</th>
                  <th>Check-in GPS</th>
                  <th>Check-out GPS</th>
                  <th>Vehicle</th>
                  <th>Odometer (start/end)</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ employee, record, bucket }) => (
                  <tr
                    key={employee._id}
                    className="clickable-row"
                    onClick={() => setSelectedRow({ employee, record, bucket })}
                    tabIndex={0}
                    role="button"
                    aria-label={`View attendance detail for ${employee.name}`}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedRow({ employee, record, bucket });
                      }
                    }}
                  >
                    <td>
                      <div style={{ fontWeight: 600, color: "var(--text-h)" }}>{employee.name}</div>
                      <div className="text-muted" style={{ fontSize: 12 }}>{employee.employeeCode}</div>
                    </td>
                    <td>
                      {formatTime(record?.punchIn?.time)}
                      {record?.lateMinutes > 0 && (
                        <div className="text-muted" style={{ fontSize: 12, color: "var(--danger)" }}>
                          Late by {record.lateMinutes} min
                        </div>
                      )}
                    </td>
                    <td>{formatTime(record?.punchOut?.time)}</td>
                    <td>{record?.punchOut ? formatMinutes(record.workingMinutes) : record ? "In progress" : "--"}</td>
                    <td>{gpsLabel(record?.punchIn)}</td>
                    <td>{gpsLabel(record?.punchOut)}</td>
                    <td>
                      {employee.assignedVehicle ? employee.assignedVehicle.vehicleNumber : <span className="text-muted">--</span>}
                    </td>
                    <td>
                      {record?.punchIn?.odometerReading != null ? record.punchIn.odometerReading.toLocaleString() : "--"} /{" "}
                      {record?.punchOut?.odometerReading != null ? record.punchOut.odometerReading.toLocaleString() : "--"}
                    </td>
                    <td>
                      <span className={`badge ${bucketBadgeClass(bucket)}`}>{BUCKET_LABELS[bucket] || "--"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {selectedRow && (
        <AttendanceDetailModal
          employee={selectedRow.employee}
          date={date}
          record={selectedRow.record}
          bucket={selectedRow.bucket}
          onClose={() => setSelectedRow(null)}
        />
      )}
    </>
  );
}
