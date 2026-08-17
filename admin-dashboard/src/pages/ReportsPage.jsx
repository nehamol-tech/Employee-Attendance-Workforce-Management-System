import { useEffect, useState } from "react";
import { listEmployees } from "../api/employees";
import { listVehicles } from "../api/vehicles";
import SummaryCards from "../components/reports/SummaryCards";
import AttendanceReportSection from "../components/reports/AttendanceReportSection";
import FuelReportSection from "../components/reports/FuelReportSection";
import VehicleReportSection from "../components/reports/VehicleReportSection";
import LeaveReportSection from "../components/reports/LeaveReportSection";
import HolidayReportSection from "../components/reports/HolidayReportSection";

const TABS = [
  { key: "attendance", label: "Attendance" },
  { key: "fuel", label: "Fuel" },
  { key: "vehicle", label: "Vehicle" },
  { key: "leave", label: "Leave" },
  { key: "holiday", label: "Holiday" },
];

// Employees and vehicles are fetched once here and handed down to whichever
// section needs them, instead of each of the five sections re-fetching the
// same two rosters independently.
export default function ReportsPage() {
  const [employees, setEmployees] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState("attendance");

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [employeeList, vehicleList] = await Promise.all([listEmployees(), listVehicles()]);
        setEmployees(employeeList.filter((e) => e.role === "employee" && e.status === "active"));
        setVehicles(vehicleList);
      } catch (err) {
        setError(err.response?.data?.message || "Could not load report data");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <>
      <div className="topbar">
        <h1 style={{ fontSize: 16 }}>Reports</h1>
      </div>

      <div className="page-content">
        <SummaryCards />

        {error && <p className="error-text" style={{ marginBottom: 12 }}>{error}</p>}

        {!loading && (
          <>
            <div className="tab-group">
              {TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  className={"tab-btn" + (tab === t.key ? " active" : "")}
                  onClick={() => setTab(t.key)}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {tab === "attendance" && <AttendanceReportSection employees={employees} />}
            {tab === "fuel" && <FuelReportSection employees={employees} vehicles={vehicles} />}
            {tab === "vehicle" && <VehicleReportSection employees={employees} vehicles={vehicles} />}
            {tab === "leave" && <LeaveReportSection employees={employees} />}
            {tab === "holiday" && <HolidayReportSection />}
          </>
        )}
      </div>
    </>
  );
}
