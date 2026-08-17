const jwt = require("jsonwebtoken");
const ApiError = require("../utils/ApiError");
const Employee = require("../models/Employee");

// Verifies the bearer JWT and loads the employee onto req.employee.
// Also enforces device binding: a token minted for deviceId X is rejected
// if the employee's bound device has since changed (e.g. admin reset it
// after a lost phone), so a stolen/duplicated token can't outlive a reset.
async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;

    if (!token) {
      throw new ApiError(401, "Missing bearer token");
    }

    const payload = jwt.verify(token, process.env.JWT_SECRET);

    const employee = await Employee.findById(payload.sub);
    if (!employee || employee.status !== "active") {
      throw new ApiError(401, "Account not found or inactive");
    }

    // Tokens issued before tokenVersion existed have no such claim -- treat
    // that as version 0, matching every employee's default, so this rollout
    // doesn't invalidate every session already in flight. A PIN reset or
    // device reset bumps employee.tokenVersion, which immediately makes any
    // outstanding token (old-format or new) fail this check.
    const tokenVersion = payload.tokenVersion ?? 0;
    if (tokenVersion !== employee.tokenVersion) {
      throw new ApiError(401, "Session expired. Please log in again.");
    }

    if (employee.role !== "admin" && employee.deviceId !== payload.deviceId) {
      throw new ApiError(401, "Device no longer authorized. Contact admin to re-bind.");
    }

    req.employee = employee;
    req.tokenDeviceId = payload.deviceId;
    next();
  } catch (err) {
    if (err instanceof ApiError) return next(err);
    next(new ApiError(401, "Invalid or expired token"));
  }
}

function requireAdmin(req, res, next) {
  if (!req.employee || req.employee.role !== "admin") {
    return next(new ApiError(403, "Admin access required"));
  }
  next();
}

module.exports = { requireAuth, requireAdmin };
