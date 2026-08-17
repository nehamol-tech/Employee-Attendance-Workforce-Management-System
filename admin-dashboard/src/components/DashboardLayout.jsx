import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

// Nav items are added here as each dashboard page gets built.
const NAV_ITEMS = [
  { to: "/", label: "Live GPS Tracking", end: true },
  { to: "/employees", label: "Employees", end: false },
  { to: "/leaves", label: "Leave Approval", end: false },
  { to: "/vehicles", label: "Vehicles", end: false },
  { to: "/attendance", label: "Attendance", end: false },
  { to: "/lunch", label: "Lunch Time", end: false },
  { to: "/fuel", label: "Fuel Tracking", end: false },
  { to: "/holidays", label: "Holidays", end: false },
  { to: "/reports", label: "Reports", end: false },
  { to: "/office-locations", label: "Office Locations", end: false },
  { to: "/payslips", label: "Payslips", end: false },
];

export default function DashboardLayout() {
  const { profile, logout } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">AADRIK INTELLIGENT TRACKER</div>
        <nav className="sidebar-nav">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => "sidebar-link" + (isActive ? " active" : "")}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div style={{ fontWeight: 600, color: "var(--text-h)" }}>{profile?.name}</div>
          <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 10 }}>{profile?.employeeCode}</div>
          <button className="btn btn-secondary" style={{ width: "100%" }} onClick={handleLogout}>
            Log out
          </button>
        </div>
      </aside>
      <div className="main-area">
        <Outlet />
      </div>
    </div>
  );
}
