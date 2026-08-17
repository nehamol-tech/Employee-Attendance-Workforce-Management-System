const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const path = require("path");

const authRoutes = require("./routes/authRoutes");
const employeeRoutes = require("./routes/employeeRoutes");
const vehicleRoutes = require("./routes/vehicleRoutes");
const attendanceRoutes = require("./routes/attendanceRoutes");
const leaveRoutes = require("./routes/leaveRoutes");
const fuelRoutes = require("./routes/fuelRoutes");
const locationRoutes = require("./routes/locationRoutes");
const holidayRoutes = require("./routes/holidayRoutes");
const reportRoutes = require("./routes/reportRoutes");
const officeLocationRoutes = require("./routes/officeLocationRoutes");
const payslipRoutes = require("./routes/payslipRoutes");
const faceRoutes = require("./routes/faceRoutes");
const lunchRoutes = require("./routes/lunchRoutes");
const { notFound, errorHandler } = require("./middleware/errorHandler");
const ApiError = require("./utils/ApiError");

const app = express();

// In production the app only ever receives traffic via the Cloudflare
// Tunnel (cloudflared connects directly to this process on localhost:5000 --
// see deployment notes), which is exactly one reverse-proxy hop. Without
// this, Express's req.ip (and express-rate-limit's default keyGenerator)
// resolves to that hop's own loopback address for EVERY request instead of
// the real client IP, so every user would share a single rate-limit bucket
// -- one busy employee could lock out logins for everyone else. Harmless in
// local dev (no proxy in front, so there's no X-Forwarded-For to trust).
app.set("trust proxy", 1);

// Allowed browser origins for the admin dashboard, from CORS_ALLOWED_ORIGINS
// (comma-separated) in .env. This only affects browser clients -- the
// mobile app and server-to-server/curl requests send no Origin header at
// all, so CORS doesn't apply to them and this can't break mobile app access.
const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

// Middleware
app.use(express.json());
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      callback(new ApiError(403, "Not allowed by CORS"));
    },
  })
);
// Photos are served as plain <img src> from the admin dashboard and mobile
// app, which cross-origin-resource-policy under helmet's defaults would block.
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
// "dev" is colorized/concise for a local terminal; "combined" (Apache
// combined log format: IP, timestamp, method, status, size, referrer,
// user-agent) is what production log aggregation tools expect.
app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));

// Uploaded selfie/odometer/bill photos, served statically.
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

// Home Route
app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Welcome to Aadrik Employee Tracker API 🚀"
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/employees", employeeRoutes);
app.use("/api/vehicles", vehicleRoutes);
app.use("/api/attendance", attendanceRoutes);
app.use("/api/leave", leaveRoutes);
app.use("/api/fuel", fuelRoutes);
app.use("/api/location", locationRoutes);
app.use("/api/holidays", holidayRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/office-locations", officeLocationRoutes);
app.use("/api/payslips", payslipRoutes);
app.use("/api/face", faceRoutes);
app.use("/api/lunch", lunchRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;