import { useState } from "react";
import { Link } from "react-router-dom";
import { forgotPin } from "../api/auth";

export default function ForgotPinPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await forgotPin(email.trim());
      // Always shows the same success state, whether or not the email
      // matched an account -- the backend responds identically either way,
      // so this page can't be used to discover which emails have accounts.
      setSent(true);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-shell">
      <div className="card login-card">
        <div>
          <h1>Forgot PIN</h1>
          <p style={{ color: "var(--text-muted)" }}>Admin dashboard</p>
        </div>

        {sent ? (
          <>
            <p>If that email is registered, a reset link has been sent. Check your inbox (and spam folder).</p>
            <Link className="btn" to="/login">
              Back to login
            </Link>
          </>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div className="field">
              <label htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoFocus
                required
              />
            </div>

            {error && <p className="error-text">{error}</p>}

            <button className="btn" type="submit" disabled={loading}>
              {loading ? "Sending..." : "Send reset link"}
            </button>
            <Link to="/login" style={{ textAlign: "center" }}>
              Back to login
            </Link>
          </form>
        )}
      </div>
    </div>
  );
}
