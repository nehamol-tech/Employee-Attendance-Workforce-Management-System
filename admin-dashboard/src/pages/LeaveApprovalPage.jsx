import { useEffect, useMemo, useState, useCallback } from "react";
import { listLeaves } from "../api/leaves";
import LeaveReviewDialog from "../components/leaves/LeaveReviewDialog";
import { typeLabel, durationLabel, statusBadgeClass } from "../utils/leaveDuration";

const TABS = [
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
  { key: "all", label: "All" },
];

function formatDate(dateStr) {
  if (!dateStr) return "--";
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function formatDateTime(iso) {
  if (!iso) return "--";
  return new Date(iso).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function LeaveApprovalPage() {
  const [leaves, setLeaves] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState("pending");
  const [reviewState, setReviewState] = useState(null); // { leave, decision }
  const [toast, setToast] = useState(null);

  const load = useCallback(async () => {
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
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const counts = useMemo(() => {
    const c = { pending: 0, approved: 0, rejected: 0, all: leaves.length };
    for (const l of leaves) c[l.status] = (c[l.status] || 0) + 1;
    return c;
  }, [leaves]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leaves.filter((l) => {
      if (tab !== "all" && l.status !== tab) return false;
      if (q) {
        const haystack = `${l.employee?.name || ""} ${l.employee?.employeeCode || ""}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [leaves, search, tab]);

  function openReview(leave, decision) {
    setReviewState({ leave, decision });
  }

  function handleReviewed(updated) {
    setLeaves((prev) => prev.map((l) => (l._id === updated._id ? { ...l, ...updated, employee: l.employee } : l)));
    setToast(`Request ${updated.status}`);
    setReviewState(null);
  }

  return (
    <>
      <div className="topbar">
        <h1 style={{ fontSize: 16 }}>Leave Approval</h1>
      </div>

      <div className="page-content">
        <div className="tab-group">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              className={"tab-btn" + (tab === t.key ? " active" : "")}
              onClick={() => setTab(t.key)}
            >
              {t.label}
              <span className="tab-count">{counts[t.key] || 0}</span>
            </button>
          ))}
        </div>

        <div className="toolbar">
          <input
            className="search-input"
            placeholder="Search by employee name or code..."
            aria-label="Search leave requests by employee name or code"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {toast && <div className="toast">{toast}</div>}
        {error && <p className="error-text" style={{ marginBottom: 12 }}>{error}</p>}

        <div className="card table-wrap">
          {loading ? (
            <div className="empty-state">Loading leave requests...</div>
          ) : filtered.length === 0 ? (
            <div className="empty-state">
              {leaves.length === 0 ? "No leave requests yet." : "No requests match your search/filter."}
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Type</th>
                  <th>From</th>
                  <th>To</th>
                  <th>Duration</th>
                  <th>Reason</th>
                  <th>Applied</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((l) => {
                  const isPermission = l.type === "permission";
                  const fromLabel = isPermission ? formatDate(l.date) : formatDate(l.fromDate);
                  const toLabel = isPermission ? formatDate(l.date) : formatDate(l.toDate);
                  return (
                    <tr key={l._id}>
                      <td>
                        <div style={{ fontWeight: 600, color: "var(--text-h)" }}>{l.employee?.name || "Unknown"}</div>
                        <div className="text-muted" style={{ fontSize: 12 }}>{l.employee?.employeeCode}</div>
                      </td>
                      <td>{typeLabel(l)}</td>
                      <td>
                        {fromLabel}
                        {isPermission && (
                          <div className="text-muted" style={{ fontSize: 12 }}>
                            {l.fromTime}
                          </div>
                        )}
                      </td>
                      <td>
                        {toLabel}
                        {isPermission && (
                          <div className="text-muted" style={{ fontSize: 12 }}>
                            {l.toTime}
                          </div>
                        )}
                      </td>
                      <td>{durationLabel(l)}</td>
                      <td className="reason-cell" title={l.reason}>{l.reason}</td>
                      <td>{formatDateTime(l.createdAt)}</td>
                      <td>
                        <span className={`badge ${statusBadgeClass(l.status)}`}>
                          {l.status[0].toUpperCase() + l.status.slice(1)}
                        </span>
                        {l.status !== "pending" && l.reviewNote && (
                          <div className="text-muted" style={{ fontSize: 12, marginTop: 4, maxWidth: 160 }}>
                            "{l.reviewNote}"
                          </div>
                        )}
                      </td>
                      <td>
                        {l.status === "pending" ? (
                          <div className="row-actions">
                            <button className="btn-link" onClick={() => openReview(l, "approved")}>
                              Approve
                            </button>
                            <button className="btn-link btn-link-danger" onClick={() => openReview(l, "rejected")}>
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-muted" style={{ fontSize: 12 }}>Read-only</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {reviewState && (
        <LeaveReviewDialog
          leave={reviewState.leave}
          decision={reviewState.decision}
          employeeLabel={`${reviewState.leave.employee?.name || "Unknown"} (${reviewState.leave.employee?.employeeCode || "--"})`}
          summary={`${typeLabel(reviewState.leave)} · ${
            reviewState.leave.type === "permission"
              ? `${formatDate(reviewState.leave.date)}, ${reviewState.leave.fromTime}-${reviewState.leave.toTime}`
              : `${formatDate(reviewState.leave.fromDate)} - ${formatDate(reviewState.leave.toDate)}`
          } (${durationLabel(reviewState.leave)})`}
          onClose={() => setReviewState(null)}
          onDone={handleReviewed}
        />
      )}
    </>
  );
}
