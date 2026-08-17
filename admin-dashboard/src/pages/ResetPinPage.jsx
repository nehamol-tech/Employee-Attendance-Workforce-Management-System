import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { resetPinWithToken } from "../api/auth";

export default function ResetPinPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";
  const navigate = useNavigate();

  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);

    if (!/^\d{4}$/.test(newPin)) {
      setError("PIN must be exactly 4 digits.");
      return;
    }
    if (newPin !== confirmPin) {
      setError("PINs don't match.");
      return;
    }

    setLoading(true);
    try {
      await resetPinWithToken(token, newPin);
      setDone(true);
      setTimeout(() => navigate("/login", { replace: true }), 2000);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Could not reset PIN.");
    } finally {
      setLoading(false);
    }
  }

  if (!token) {
    return (
      <div className="login-shell">
        <div className="card login-card">
          <h1>Reset PIN</h1>
          <p className="error-text">This link is missing its reset token. Request a new one from the login page.</p>
          <Link className="btn" to="/forgot-pin">
            Request reset link
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="login-shell">
      <div className="card login-card">
        <div>
          <h1>Reset PIN</h1>
          <p style={{ color: "var(--text-muted)" }}>Choose a new 4-digit PIN</p>
        </div>

        {done ? (
          <p>PIN updated. Redirecting to login...</p>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div className="field">
              <label htmlFor="newPin">New PIN</label>
              <input
                id="newPin"
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))}
                autoFocus
                required
              />
            </div>

            <div className="field">
              <label htmlFor="confirmPin">Confirm new PIN</label>
              <input
                id="confirmPin"
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ""))}
                required
              />
            </div>

            {error && <p className="error-text">{error}</p>}

            <button className="btn" type="submit" disabled={loading}>
              {loading ? "Saving..." : "Set new PIN"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
