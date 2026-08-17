import { useEffect, useMemo, useState, useCallback } from "react";
import { listHolidays, deleteHoliday } from "../api/holidays";
import HolidayFormModal from "../components/holidays/HolidayFormModal";
import ConfirmDialog from "../components/ConfirmDialog";

function formatDate(dateStr) {
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

export default function HolidaysPage() {
  const [holidays, setHolidays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [search, setSearch] = useState("");
  const [yearFilter, setYearFilter] = useState("all");

  const [formOpen, setFormOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [toast, setToast] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listHolidays();
      setHolidays(data);
    } catch (err) {
      setError(err.response?.data?.message || "Could not load holidays");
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

  const years = useMemo(() => {
    const set = new Set(holidays.map((h) => h.date.slice(0, 4)));
    set.add(String(new Date().getFullYear()));
    return [...set].sort();
  }, [holidays]);

  const existingDates = useMemo(() => new Set(holidays.map((h) => h.date)), [holidays]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return holidays.filter((h) => {
      if (yearFilter !== "all" && !h.date.startsWith(yearFilter)) return false;
      if (q && !h.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [holidays, search, yearFilter]);

  function handleCreated(created) {
    setHolidays((prev) => [...prev, created].sort((a, b) => a.date.localeCompare(b.date)));
    setFormOpen(false);
    setToast("Holiday added");
  }

  async function confirmDeleteHoliday() {
    setActionLoading(true);
    setActionError(null);
    try {
      await deleteHoliday(confirmDelete._id);
      setHolidays((prev) => prev.filter((h) => h._id !== confirmDelete._id));
      setConfirmDelete(null);
      setToast(`"${confirmDelete.name}" removed`);
    } catch (err) {
      setActionError(err.response?.data?.message || "Could not delete this holiday");
    } finally {
      setActionLoading(false);
    }
  }

  return (
    <>
      <div className="topbar">
        <h1 style={{ fontSize: 16 }}>Holidays</h1>
        <button className="btn" onClick={() => setFormOpen(true)}>
          + Add Holiday
        </button>
      </div>

      <div className="page-content">
        <div className="toolbar">
          <input
            className="search-input"
            placeholder="Search by holiday name..."
            aria-label="Search holidays by name"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select value={yearFilter} onChange={(e) => setYearFilter(e.target.value)} aria-label="Filter by year">
            <option value="all">All years</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        {toast && <div className="toast">{toast}</div>}
        {error && <p className="error-text" style={{ marginBottom: 12 }}>{error}</p>}

        <div className="card table-wrap">
          {loading ? (
            <div className="empty-state">Loading holidays...</div>
          ) : filtered.length === 0 ? (
            <div className="empty-state">
              {holidays.length === 0 ? "No holidays added yet." : "No holidays match your search/filter."}
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Holiday name</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((h) => (
                  <tr key={h._id}>
                    <td>{formatDate(h.date)}</td>
                    <td>{h.name}</td>
                    <td>
                      <button className="btn-link btn-link-danger" onClick={() => setConfirmDelete(h)}>
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {formOpen && (
        <HolidayFormModal existingDates={existingDates} onClose={() => setFormOpen(false)} onCreated={handleCreated} />
      )}

      {confirmDelete && (
        <ConfirmDialog
          title="Delete holiday"
          message={`Remove "${confirmDelete.name}" on ${formatDate(confirmDelete.date)}? This can't be undone.`}
          confirmLabel="Delete"
          danger
          loading={actionLoading}
          error={actionError}
          onConfirm={confirmDeleteHoliday}
          onClose={() => {
            setConfirmDelete(null);
            setActionError(null);
          }}
        />
      )}
    </>
  );
}
