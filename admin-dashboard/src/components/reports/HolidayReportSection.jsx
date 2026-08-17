import { useEffect, useMemo, useState } from "react";
import { listHolidays } from "../../api/holidays";
import { downloadCsv } from "../../utils/csvExport";

function formatDate(dateStr) {
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

export default function HolidayReportSection() {
  const [holidays, setHolidays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [yearFilter, setYearFilter] = useState("all");

  useEffect(() => {
    (async () => {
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
    })();
  }, []);

  const years = useMemo(() => {
    const set = new Set(holidays.map((h) => h.date.slice(0, 4)));
    set.add(String(new Date().getFullYear()));
    return [...set].sort();
  }, [holidays]);

  const filtered = useMemo(() => {
    if (yearFilter === "all") return holidays;
    return holidays.filter((h) => h.date.startsWith(yearFilter));
  }, [holidays, yearFilter]);

  function handleExport() {
    downloadCsv(
      "holiday-report.csv",
      [
        { key: "date", label: "Date" },
        { key: "name", label: "Holiday Name" },
      ],
      filtered.map((h) => ({ date: h.date, name: h.name }))
    );
  }

  return (
    <div>
      <div className="toolbar">
        <select value={yearFilter} onChange={(e) => setYearFilter(e.target.value)} aria-label="Filter by year">
          <option value="all">All years</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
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
          <div className="empty-state">Loading holidays...</div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">No holidays for this year.</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Holiday name</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((h) => (
                <tr key={h._id}>
                  <td>{formatDate(h.date)}</td>
                  <td>{h.name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
