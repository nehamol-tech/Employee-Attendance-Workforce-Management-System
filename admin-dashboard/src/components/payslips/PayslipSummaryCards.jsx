import { useEffect, useState } from "react";
import { listPayslips } from "../../api/payslips";
import StatCard from "../reports/StatCard";
import { currentMonthRange } from "../../utils/dateHelpers";
import { formatCurrency } from "../../utils/payslipHelpers";

// Re-fetched whenever `refreshKey` changes (bumped by the parent page after
// any create/update/delete), so the cards stay in sync with the table
// without polling on a timer the way the live map does.
export default function PayslipSummaryCards({ totalEmployees, refreshKey }) {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const { year, month } = currentMonthRange();

        const [generated, paid, draft, paidThisMonth] = await Promise.all([
          listPayslips({ status: "generated", limit: 1 }),
          listPayslips({ status: "paid", limit: 1 }),
          listPayslips({ status: "draft", limit: 1 }),
          listPayslips({ status: "paid", month, year, limit: 500 }),
        ]);

        setStats({
          payslipsGenerated: generated.total + paid.total,
          pendingPayslips: draft.total,
          totalPaidThisMonth: paidThisMonth.payslips.reduce((sum, p) => sum + p.netSalary, 0),
        });
      } catch (err) {
        setError(err.response?.data?.message || "Could not load payslip summary");
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  if (loading) {
    return (
      <div className="stat-grid">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="card stat-card stat-card-loading" />
        ))}
      </div>
    );
  }

  if (error) return <p className="error-text" style={{ marginBottom: 16 }}>{error}</p>;

  return (
    <div className="stat-grid">
      <StatCard label="Total Employees" value={totalEmployees} />
      <StatCard label="Payslips Generated" value={stats.payslipsGenerated} tone="good" />
      <StatCard label="Pending Payslips" value={stats.pendingPayslips} tone="warn" />
      <StatCard label="Total Salary Paid This Month" value={formatCurrency(stats.totalPaidThisMonth)} />
    </div>
  );
}
