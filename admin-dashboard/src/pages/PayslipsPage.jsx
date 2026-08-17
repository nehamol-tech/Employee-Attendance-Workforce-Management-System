import { useEffect, useMemo, useState, useCallback } from "react";
import { listPayslips, deletePayslip, downloadPayslipPdf } from "../api/payslips";
import { listEmployees } from "../api/employees";
import PayslipSummaryCards from "../components/payslips/PayslipSummaryCards";
import PayslipFormModal from "../components/payslips/PayslipFormModal";
import PayslipViewModal from "../components/payslips/PayslipViewModal";
import ConfirmDialog from "../components/ConfirmDialog";
import Pagination from "../components/Pagination";
import { MONTH_NAMES, STATUS_LABELS, STATUS_BADGE_CLASS, formatCurrency } from "../utils/payslipHelpers";

const CURRENT_YEAR = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: 6 }, (_, i) => CURRENT_YEAR - i);

// Exports the currently-filtered page-independent result set as CSV, which
// Excel opens natively -- avoids pulling in a spreadsheet-writing library
// (xlsx) and a dedicated backend export endpoint for what's fundamentally a
// flat table dump.
function exportCsv(payslips) {
  const header = ["Employee", "Employee Code", "Month", "Year", "Gross Salary", "Net Salary", "Status"];
  const rows = payslips.map((p) => [
    p.employeeName,
    p.employeeCode,
    MONTH_NAMES[p.month - 1],
    p.year,
    p.grossSalary.toFixed(2),
    p.netSalary.toFixed(2),
    STATUS_LABELS[p.status],
  ]);
  const csv = [header, ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
    .join("\r\n");

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `payslips-${Date.now()}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function PayslipsPage() {
  const [employees, setEmployees] = useState([]);
  const [payslips, setPayslips] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [search, setSearch] = useState("");
  const [monthFilter, setMonthFilter] = useState("all");
  const [yearFilter, setYearFilter] = useState("all");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const [formModal, setFormModal] = useState(null); // { mode: 'create' | 'edit', payslip? }
  const [viewPayslip, setViewPayslip] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const employeeList = await listEmployees();
        setEmployees(employeeList.filter((e) => e.role === "employee" && e.status === "active"));
      } catch {
        // Non-fatal for the page itself -- the table/filters below surface their own errors.
      }
    })();
  }, []);

  const departments = useMemo(
    () => [...new Set(employees.map((e) => e.department).filter(Boolean))].sort(),
    [employees]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = { page, limit: 20 };
      if (search.trim()) params.search = search.trim();
      if (monthFilter !== "all") params.month = monthFilter;
      if (yearFilter !== "all") params.year = yearFilter;
      if (departmentFilter !== "all") params.department = departmentFilter;
      if (statusFilter !== "all") params.status = statusFilter;

      const data = await listPayslips(params);
      setPayslips(data.payslips);
      setTotalPages(data.totalPages);
    } catch (err) {
      setError(err.response?.data?.message || "Could not load payslips");
    } finally {
      setLoading(false);
    }
  }, [page, search, monthFilter, yearFilter, departmentFilter, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  // Any filter change resets to page 1 -- otherwise a narrower filter could
  // land the admin on a now-nonexistent page N.
  useEffect(() => {
    setPage(1);
  }, [search, monthFilter, yearFilter, departmentFilter, statusFilter]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  function bumpRefresh() {
    setRefreshKey((k) => k + 1);
  }

  function handleSaved() {
    setFormModal(null);
    load();
    bumpRefresh();
    setToast(formModal?.mode === "edit" ? "Payslip updated" : "Payslip generated");
  }

  async function confirmDeletePayslip() {
    setActionLoading(true);
    setActionError(null);
    try {
      await deletePayslip(confirmDelete._id);
      setConfirmDelete(null);
      load();
      bumpRefresh();
      setToast(`Payslip for ${confirmDelete.employeeName} deleted`);
    } catch (err) {
      setActionError(err.response?.data?.message || "Could not delete payslip");
    } finally {
      setActionLoading(false);
    }
  }

  async function handleDownload(p) {
    try {
      await downloadPayslipPdf(p._id, `payslip-${p.employeeCode}-${MONTH_NAMES[p.month - 1]}-${p.year}.pdf`);
    } catch {
      setToast("Could not download PDF");
    }
  }

  async function handleExportExcel() {
    // Exports everything matching the current filters, not just the visible
    // page -- pulls up to 2000 rows in one call, which comfortably covers a
    // small/mid company's payroll history.
    try {
      const params = { limit: 2000 };
      if (search.trim()) params.search = search.trim();
      if (monthFilter !== "all") params.month = monthFilter;
      if (yearFilter !== "all") params.year = yearFilter;
      if (departmentFilter !== "all") params.department = departmentFilter;
      if (statusFilter !== "all") params.status = statusFilter;
      const data = await listPayslips(params);
      exportCsv(data.payslips);
    } catch {
      setToast("Could not export payslips");
    }
  }

  return (
    <>
      <div className="topbar">
        <h1 style={{ fontSize: 16 }}>Payslips</h1>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-secondary" onClick={handleExportExcel}>
            Export Excel
          </button>
          <button className="btn" onClick={() => setFormModal({ mode: "create" })}>
            + Generate Payslip
          </button>
        </div>
      </div>

      <div className="page-content">
        <PayslipSummaryCards totalEmployees={employees.length} refreshKey={refreshKey} />

        <div className="toolbar">
          <input
            className="search-input"
            placeholder="Search by employee name or code..."
            aria-label="Search payslips by employee name or code"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)} aria-label="Filter by month">
            <option value="all">All months</option>
            {MONTH_NAMES.map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
              </option>
            ))}
          </select>
          <select value={yearFilter} onChange={(e) => setYearFilter(e.target.value)} aria-label="Filter by year">
            <option value="all">All years</option>
            {YEAR_OPTIONS.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <select value={departmentFilter} onChange={(e) => setDepartmentFilter(e.target.value)} aria-label="Filter by department">
            <option value="all">All departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status">
            <option value="all">All statuses</option>
            <option value="draft">Draft</option>
            <option value="generated">Generated</option>
            <option value="paid">Paid</option>
          </select>
        </div>

        {toast && <div className="toast">{toast}</div>}
        {error && <p className="error-text" style={{ marginBottom: 12 }}>{error}</p>}

        <div className="card table-wrap">
          {loading ? (
            <div className="empty-state">Loading payslips...</div>
          ) : payslips.length === 0 ? (
            <div className="empty-state">No payslips match your filters. Click "Generate Payslip" to create one.</div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Employee Code</th>
                  <th>Month</th>
                  <th>Gross Salary</th>
                  <th>Net Salary</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {payslips.map((p) => (
                  <tr key={p._id}>
                    <td>{p.employeeName}</td>
                    <td>{p.employeeCode}</td>
                    <td>
                      {MONTH_NAMES[p.month - 1]} {p.year}
                    </td>
                    <td>{formatCurrency(p.grossSalary)}</td>
                    <td style={{ fontWeight: 600 }}>{formatCurrency(p.netSalary)}</td>
                    <td>
                      <span className={`badge ${STATUS_BADGE_CLASS[p.status]}`}>{STATUS_LABELS[p.status]}</span>
                    </td>
                    <td>
                      <div className="row-actions">
                        <button className="btn-link" onClick={() => setViewPayslip(p)}>
                          View
                        </button>
                        <button className="btn-link" onClick={() => setFormModal({ mode: "edit", payslip: p })}>
                          Edit
                        </button>
                        <button className="btn-link" onClick={() => handleDownload(p)}>
                          Download PDF
                        </button>
                        <button className="btn-link btn-link-danger" onClick={() => setConfirmDelete(p)}>
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <Pagination page={page} totalPages={totalPages} onChange={setPage} />
        </div>
      </div>

      {formModal && (
        <PayslipFormModal
          mode={formModal.mode}
          payslip={formModal.payslip}
          employees={employees}
          onClose={() => setFormModal(null)}
          onSaved={handleSaved}
        />
      )}

      {viewPayslip && <PayslipViewModal payslip={viewPayslip} onClose={() => setViewPayslip(null)} onDownload={() => handleDownload(viewPayslip)} />}

      {confirmDelete && (
        <ConfirmDialog
          title="Delete payslip"
          message={`Permanently delete the payslip for ${confirmDelete.employeeName} (${MONTH_NAMES[confirmDelete.month - 1]} ${confirmDelete.year})? This can't be undone.`}
          confirmLabel="Delete permanently"
          danger
          loading={actionLoading}
          error={actionError}
          onConfirm={confirmDeletePayslip}
          onClose={() => {
            setConfirmDelete(null);
            setActionError(null);
          }}
        />
      )}
    </>
  );
}
