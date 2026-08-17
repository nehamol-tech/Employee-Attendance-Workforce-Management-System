const bcrypt = require("bcrypt");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const Employee = require("../models/Employee");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const { sendMail } = require("../utils/mailer");

const PIN_SALT_ROUNDS = 10;
const LOCKOUT_THRESHOLD = 5;
const LOCKOUT_MINUTES = 15;
const RESET_TOKEN_MINUTES = 30;

// Computed once at module load (not per-request) so a login attempt for a
// nonexistent employeeCode still pays the same bcrypt cost as a real one --
// otherwise "no such employee" would return near-instantly while "wrong PIN"
// takes ~100ms, letting an attacker enumerate valid employee codes purely
// from response time.
const DUMMY_HASH = bcrypt.hashSync("no-such-employee-timing-guard", PIN_SALT_ROUNDS);

function signToken(employee, deviceId) {
  return jwt.sign(
    { sub: employee._id.toString(), role: employee.role, deviceId, tokenVersion: employee.tokenVersion },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
  );
}

function publicEmployee(employee) {
  return {
    id: employee._id,
    employeeCode: employee.employeeCode,
    name: employee.name,
    phone: employee.phone,
    role: employee.role,
    status: employee.status,
    assignedVehicle: employee.assignedVehicle,
    faceRegistered: employee.faceRegistered,
  };
}

// Employee (or admin) login. First login from a given account binds that
// device permanently — this is what "the link downloaded via employee code"
// turns into in practice: the code+PIN pair is the one-time setup step,
// device binding is what makes it sticky afterwards.
const login = asyncHandler(async (req, res) => {
  const { employeeCode, pin, deviceId, deviceModel } = req.body;

  if (!employeeCode || !pin || !deviceId) {
    throw new ApiError(400, "employeeCode, pin, and deviceId are required");
  }

  const employee = await Employee.findOne({ employeeCode: employeeCode.trim().toUpperCase() });

  // Always run a real bcrypt compare, whether or not employeeCode matched a
  // real account -- see DUMMY_HASH above.
  const pinOk = await bcrypt.compare(pin, employee?.pinHash || DUMMY_HASH);

  const now = new Date();
  if (employee?.lockedUntil && employee.lockedUntil > now) {
    const minutesLeft = Math.ceil((employee.lockedUntil - now) / 60000);
    throw new ApiError(423, `Too many failed attempts. Try again in ${minutesLeft} minute${minutesLeft === 1 ? "" : "s"}.`);
  }

  const credentialsValid = !!employee && employee.status === "active" && pinOk;

  if (!credentialsValid) {
    // Only track failures against a real, active account -- there's nothing
    // to lock for a nonexistent employeeCode.
    if (employee && employee.status === "active") {
      employee.failedLoginAttempts += 1;
      if (employee.failedLoginAttempts >= LOCKOUT_THRESHOLD) {
        employee.lockedUntil = new Date(now.getTime() + LOCKOUT_MINUTES * 60000);
        employee.failedLoginAttempts = 0;
      }
      await employee.save();
    }
    throw new ApiError(401, "Invalid employee code or PIN");
  }

  employee.failedLoginAttempts = 0;
  employee.lockedUntil = null;

  if (!employee.deviceId) {
    employee.deviceId = deviceId;
    employee.deviceBoundAt = new Date();
    employee.deviceModel = deviceModel || null;
  } else if (employee.deviceId !== deviceId) {
    await employee.save(); // persist the failure-count reset even though this login is refused
    throw new ApiError(
      403,
      "This account is already bound to another device. Ask your admin to reset device binding."
    );
  }

  await employee.save();

  const token = signToken(employee, deviceId);
  res.json({ success: true, token, employee: publicEmployee(employee) });
});

// One-time bootstrap for the very first admin account. Requires the
// ADMIN_SETUP_CODE from .env — rotate/remove that value after use.
const registerAdmin = asyncHandler(async (req, res) => {
  const { setupCode, name, phone, pin } = req.body;

  if (setupCode !== process.env.ADMIN_SETUP_CODE) {
    throw new ApiError(403, "Invalid setup code");
  }
  if (!name || !phone || !pin) {
    throw new ApiError(400, "name, phone, and pin are required");
  }

  // Based on the highest existing code number, not a document count -- same
  // reasoning as employeeController.nextEmployeeCode: a count silently
  // collides once any admin has ever been deleted.
  const admins = await Employee.find({ role: "admin", employeeCode: /^ADMIN-\d+$/ }, "employeeCode");
  const maxNum = admins.reduce((max, a) => {
    const n = parseInt(a.employeeCode.split("-")[1], 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);
  const employeeCode = `ADMIN-${String(maxNum + 1).padStart(2, "0")}`;

  const pinHash = await bcrypt.hash(pin, PIN_SALT_ROUNDS);
  const admin = await Employee.create({
    employeeCode,
    name,
    phone,
    pinHash,
    role: "admin",
  });

  res.status(201).json({ success: true, employee: publicEmployee(admin) });
});

function hashToken(rawToken) {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

// Step 1 of self-service PIN recovery (currently only exposed on the admin
// dashboard's login page, though nothing here is admin-specific). Always
// responds the same way whether or not the email matches an account, so a
// caller can't use this to discover which emails have accounts.
const forgotPin = asyncHandler(async (req, res) => {
  const { email } = req.body;
  if (!email) throw new ApiError(400, "email is required");

  const employee = await Employee.findOne({ email: email.trim().toLowerCase() });
  const genericResponse = { success: true, message: "If that email is registered, a reset link has been sent." };

  if (!employee) {
    res.json(genericResponse);
    return;
  }

  const rawToken = crypto.randomBytes(32).toString("hex");
  employee.resetPinTokenHash = hashToken(rawToken);
  employee.resetPinTokenExpires = new Date(Date.now() + RESET_TOKEN_MINUTES * 60000);
  await employee.save();

  const dashboardUrl = process.env.ADMIN_DASHBOARD_URL || "http://localhost:5173";
  const resetLink = `${dashboardUrl}/reset-pin?token=${rawToken}`;

  await sendMail({
    to: employee.email,
    subject: "Reset your Aadrik Tracker PIN",
    html: `
      <p>Hi ${employee.name},</p>
      <p>Click the link below to set a new PIN for your Aadrik Tracker account (${employee.employeeCode}).
      This link expires in ${RESET_TOKEN_MINUTES} minutes.</p>
      <p><a href="${resetLink}">${resetLink}</a></p>
      <p>If you didn't request this, you can ignore this email.</p>
    `,
  });

  res.json(genericResponse);
});

// Step 2: spend the emailed token to set a new PIN. Bumps tokenVersion so
// any token issued under the old PIN stops working immediately, same as an
// admin-initiated reset (see employeeController.resetPin).
const resetPinWithToken = asyncHandler(async (req, res) => {
  const { token, newPin } = req.body;
  if (!token || !newPin) throw new ApiError(400, "token and newPin are required");
  if (!/^\d{4}$/.test(newPin)) throw new ApiError(400, "newPin must be exactly 4 digits");

  const employee = await Employee.findOne({ resetPinTokenHash: hashToken(token) });
  if (!employee || !employee.resetPinTokenExpires || employee.resetPinTokenExpires < new Date()) {
    throw new ApiError(400, "This reset link is invalid or has expired. Request a new one.");
  }

  employee.pinHash = await bcrypt.hash(newPin, PIN_SALT_ROUNDS);
  employee.resetPinTokenHash = null;
  employee.resetPinTokenExpires = null;
  employee.tokenVersion += 1;
  employee.failedLoginAttempts = 0;
  employee.lockedUntil = null;
  await employee.save();

  res.json({ success: true, message: "PIN updated. You can now log in with your new PIN." });
});

const me = asyncHandler(async (req, res) => {
  res.json({ success: true, employee: publicEmployee(req.employee) });
});

module.exports = { login, registerAdmin, me, forgotPin, resetPinWithToken };
