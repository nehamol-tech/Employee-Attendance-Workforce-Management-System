import { useEffect, useState } from "react";
import { listEmployees } from "../../api/employees";
import { listVehicles } from "../../api/vehicles";
import { listDayForEmployees } from "../../api/attendance";
import { getFleetReport } from "../../api/reports";
import { listFuelEntries } from "../../api/fuel";
import StatCard from "./StatCard";
import { todayStr, currentMonthRange } from "../../utils/dateHelpers";

// "Present" counts anyone with a punch record today (present or half-day --
// status only resolves to one of those two, see attendanceService.deriveStatus),
// so it reconciles against Total: present + absent + (on leave/holiday/week-off,
// not separately carded here) === totalEmployees. "Late" is a property of a
// present record (lateMinutes > 0), not a separate bucket, so it overlaps
// Present by design rather than adding a fourth mutually-exclusive category.
export default function SummaryCards() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const today = todayStr();
        const { year, month, from, to } = currentMonthRange();

        const [employees, vehicles] = await Promise.all([listEmployees(), listVehicles()]);
        const activeEmployees = employees.filter((e) => e.role === "employee" && e.status === "active");

        const [recordsByEmployee, reports, monthFuel] = await Promise.all([
          listDayForEmployees(activeEmployees.map((e) => e._id), today),
          getFleetReport(year, month),
          listFuelEntries({ from, to }),
        ]);

        let present = 0;
        let absent = 0;
        let late = 0;
        for (const e of activeEmployees) {
          const record = recordsByEmployee.get(e._id);
          if (record) {
            present += 1;
            if (record.lateMinutes > 0) late += 1;
          } else {
            const report = reports.find((r) => r.employee.id === e._id);
            const day = report?.days.find((d) => d.date === today);
            if (day?.bucket === "absent") absent += 1;
          }
        }

        const todayFuel = monthFuel.filter((f) => f.date === today);
        const fuelCostToday = todayFuel.reduce((sum, f) => sum + f.amount, 0);
        const fuelCostMonth = monthFuel.reduce((sum, f) => sum + f.amount, 0);

        setStats({
          totalEmployees: activeEmployees.length,
          present,
          absent,
          late,
          activeVehicles: vehicles.filter((v) => v.status === "active").length,
          fuelCostToday,
          fuelCostMonth,
        });
      } catch (err) {
        setError(err.response?.data?.message || "Could not load dashboard summary");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) {
    return (
      <div className="stat-grid">
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="card stat-card stat-card-loading" />
        ))}
      </div>
    );
  }

  if (error) return <p className="error-text" style={{ marginBottom: 16 }}>{error}</p>;

  return (
    <div className="stat-grid">
      <StatCard label="Total Employees" value={stats.totalEmployees} />
      <StatCard label="Present Today" value={stats.present} tone="good" />
      <StatCard label="Absent Today" value={stats.absent} tone="bad" />
      <StatCard label="Late Today" value={stats.late} tone="warn" />
      <StatCard label="Active Vehicles" value={stats.activeVehicles} />
      <StatCard label="Fuel Cost Today" value={`₹${stats.fuelCostToday.toFixed(2)}`} />
      <StatCard label="Fuel Cost This Month" value={`₹${stats.fuelCostMonth.toFixed(2)}`} />
    </div>
  );
}
