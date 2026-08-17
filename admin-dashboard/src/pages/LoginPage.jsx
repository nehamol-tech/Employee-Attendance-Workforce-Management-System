import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [employeeCode, setEmployeeCode] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(employeeCode.trim().toUpperCase(), pin.trim());
      navigate("/", { replace: true });
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Login failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-shell">
      <form className="card login-card" onSubmit={handleSubmit}>
        <div>
          <h1>AADRIK INTELLIGENT TRACKER</h1>
          <p style={{ color: "var(--text-muted)" }}>Admin dashboard</p>
        </div>

        <div className="field">
          <label htmlFor="employeeCode">Employee code</label>
          <input
            id="employeeCode"
            value={employeeCode}
            onChange={(e) => setEmployeeCode(e.target.value)}
            placeholder="ADMIN-01"
            autoFocus
            required
          />
        </div>

        <div className="field">
          <label htmlFor="pin">PIN</label>
          <input id="pin" type="password" value={pin} onChange={(e) => setPin(e.target.value)} required />
        </div>

        {error && <p className="error-text">{error}</p>}

        <button className="btn" type="submit" disabled={loading}>
          {loading ? "Signing in..." : "Sign in"}
        </button>
        <Link to="/forgot-pin" style={{ textAlign: "center" }}>
          Forgot PIN?
        </Link>
      </form>
    </div>
  );
}
