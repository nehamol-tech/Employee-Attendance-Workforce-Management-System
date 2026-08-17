import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import ProtectedRoute from "./components/ProtectedRoute";
import DashboardLayout from "./components/DashboardLayout";
import LoginPage from "./pages/LoginPage";
import ForgotPinPage from "./pages/ForgotPinPage";
import ResetPinPage from "./pages/ResetPinPage";
import LiveMapPage from "./pages/LiveMapPage";
import EmployeesPage from "./pages/EmployeesPage";
import LeaveApprovalPage from "./pages/LeaveApprovalPage";
import VehicleManagementPage from "./pages/VehicleManagementPage";
import AttendancePage from "./pages/AttendancePage";
import FuelTrackingPage from "./pages/FuelTrackingPage";
import HolidaysPage from "./pages/HolidaysPage";
import ReportsPage from "./pages/ReportsPage";
import OfficeLocationsPage from "./pages/OfficeLocationsPage";
import PayslipsPage from "./pages/PayslipsPage";
import LunchTimePage from "./pages/LunchTimePage";

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/forgot-pin" element={<ForgotPinPage />} />
          <Route path="/reset-pin" element={<ResetPinPage />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<LiveMapPage />} />
            <Route path="employees" element={<EmployeesPage />} />
            <Route path="leaves" element={<LeaveApprovalPage />} />
            <Route path="vehicles" element={<VehicleManagementPage />} />
            <Route path="attendance" element={<AttendancePage />} />
            <Route path="lunch" element={<LunchTimePage />} />
            <Route path="fuel" element={<FuelTrackingPage />} />
            <Route path="holidays" element={<HolidaysPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="office-locations" element={<OfficeLocationsPage />} />
            <Route path="payslips" element={<PayslipsPage />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
