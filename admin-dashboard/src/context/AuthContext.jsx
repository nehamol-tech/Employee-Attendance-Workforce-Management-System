import { createContext, useContext, useState, useCallback } from "react";
import apiClient from "../api/client";

const AuthContext = createContext(null);

// This dashboard is admin-only -- a device isn't "bound" the way the mobile
// app binds employee accounts, since an admin may legitimately log in from
// several browsers/machines. We just send a fixed deviceId identifying
// "the admin dashboard" as the client.
const DASHBOARD_DEVICE_ID = "admin-dashboard-web";

function loadStoredProfile() {
  const raw = localStorage.getItem("adminProfile");
  return raw ? JSON.parse(raw) : null;
}

export function AuthProvider({ children }) {
  const [profile, setProfile] = useState(loadStoredProfile);
  const [token, setToken] = useState(() => localStorage.getItem("adminToken"));

  const login = useCallback(async (employeeCode, pin) => {
    const { data } = await apiClient.post("/auth/login", {
      employeeCode,
      pin,
      deviceId: DASHBOARD_DEVICE_ID,
      deviceModel: "Admin Dashboard (Web)",
    });

    if (data.employee.role !== "admin") {
      throw new Error("This dashboard is for admin accounts only.");
    }

    localStorage.setItem("adminToken", data.token);
    localStorage.setItem("adminProfile", JSON.stringify(data.employee));
    setToken(data.token);
    setProfile(data.employee);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem("adminToken");
    localStorage.removeItem("adminProfile");
    setToken(null);
    setProfile(null);
  }, []);

  return (
    <AuthContext.Provider value={{ profile, token, isAuthenticated: !!token, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
