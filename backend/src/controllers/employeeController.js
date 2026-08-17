const bcrypt = require("bcrypt");
const fs = require("fs");
const path = require("path");
const Employee = require("../models/Employee");
const Attendance = require("../models/Attendance");
const FuelEntry = require("../models/FuelEntry");
const Leave = require("../models/Leave");
const LocationPing = require("../models/LocationPing");
const Vehicle = require("../models/Vehicle");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const { publicUrl, UPLOAD_ROOT } = require("../middleware/upload");
const comprefaceService = require("../services/comprefaceService");

const PIN_SALT_ROUNDS = 10;

function randomPin() {
  return String(Math.floor(1000 + Math.random() * 9000)); // 4-digit PIN
}

// Based on the highest existing code number, NOT a document count -- a
// count silently collides once any employee has ever been deleted (see
// deleteEmployee), since the count drops but the codes already issued don't
// shift down to fill the gap. This also deliberately never reuses a gap
// left by a deleted employee (e.g. AADRIK-002 freed up): Payslip/FuelEntry
// etc. keep a denormalized employeeCode snapshot from that employee's
// history, and reusing their number for someone new would make old records
// ambiguous about which person they actually belong to.
async function nextEmployeeCode() {
  const employees = await Employee.find({ role: "employee", employeeCode: /^AADRIK-\d+$/ }, "employeeCode");
  const maxNum = employees.reduce((max, e) => {
    const n = parseInt(e.employeeCode.split("-")[1], 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);
  return `AADRIK-${String(maxNum + 1).padStart(3, "0")}`;
}

// emergencyContact arrives as a JSON string in the multipart body (there's
// no way to send a nested object as a plain form field), so it needs an
// explicit, tolerant parse rather than being destructured like the flat
// string fields around it.
function parseEmergencyContact(raw) {
  if (raw === undefined) return undefined;
  if (raw === "" || raw === null) return null;
  try {
    const parsed = JSON.parse(raw);
    return {
      name: parsed.name || null,
      phone: parsed.phone || null,
      relationship: parsed.relationship || null,
    };
  } catch {
    throw new ApiError(400, "emergencyContact must be valid JSON: { name, phone, relationship }");
  }
}

// Existing JSON callers (e.g. the Postman collection) send a real array;
// multipart form submission can't carry an array field reliably once it's
// empty (a zero-length repeated field is indistinguishable from "not sent
// at all"), so the admin dashboard sends it JSON-stringified instead. Both
// shapes are accepted here.
function parseWeeklyOffDays(raw) {
  if (raw === undefined) return undefined;
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

// Admin creates an employee record. Returns the plaintext PIN exactly once
// in this response — it is never retrievable again, only resettable.
// Admin sends employeeCode + PIN to the employee over WhatsApp for first login.
const createEmployee = asyncHandler(async (req, res) => {
  const { name, phone, email, assignedVehicle, department, designation } = req.body;

  if (!name || !phone) {
    throw new ApiError(400, "name and phone are required");
  }

  const employeeCode = await nextEmployeeCode();
  const pin = randomPin();
  const pinHash = await bcrypt.hash(pin, PIN_SALT_ROUNDS);
  const photoUrl = req.file ? publicUrl("profiles", req.file.filename) : null;

  const employee = await Employee.create({
    employeeCode,
    name,
    phone,
    email,
    pinHash,
    assignedVehicle: assignedVehicle || null,
    weeklyOffDays: parseWeeklyOffDays(req.body.weeklyOffDays),
    photoUrl,
    department: department || null,
    designation: designation || null,
    emergencyContact: parseEmergencyContact(req.body.emergencyContact),
  });

  res.status(201).json({
    success: true,
    employee: {
      id: employee._id,
      employeeCode: employee.employeeCode,
      name: employee.name,
      phone: employee.phone,
    },
    // Share these two values with the employee once. They are not stored anywhere in plaintext.
    firstLoginCredentials: { employeeCode: employee.employeeCode, pin },
  });
});

const listEmployees = asyncHandler(async (req, res) => {
  const employees = await Employee.find()
    .select("-pinHash")
    .populate("assignedVehicle", "vehicleNumber type")
    .sort({ employeeCode: 1 });
  res.json({ success: true, employees });
});

const getEmployee = asyncHandler(async (req, res) => {
  const employee = await Employee.findById(req.params.id)
    .select("-pinHash")
    .populate("assignedVehicle", "vehicleNumber type");
  if (!employee) throw new ApiError(404, "Employee not found");
  res.json({ success: true, employee });
});

const updateEmployee = asyncHandler(async (req, res) => {
  const { name, phone, email, status, assignedVehicle, department, designation } = req.body;

  const employee = await Employee.findById(req.params.id);
  if (!employee) throw new ApiError(404, "Employee not found");

  if (name !== undefined) employee.name = name;
  if (phone !== undefined) employee.phone = phone;
  if (email !== undefined) employee.email = email;
  if (status !== undefined) employee.status = status;
  if (assignedVehicle !== undefined) employee.assignedVehicle = assignedVehicle || null;
  const weeklyOffDays = parseWeeklyOffDays(req.body.weeklyOffDays);
  if (weeklyOffDays !== undefined) employee.weeklyOffDays = weeklyOffDays;
  if (department !== undefined) employee.department = department || null;
  if (designation !== undefined) employee.designation = designation || null;
  const emergencyContact = parseEmergencyContact(req.body.emergencyContact);
  if (emergencyContact !== undefined) employee.emergencyContact = emergencyContact;
  // Replacing the photo is optional on edit -- no new file means "keep the existing one".
  if (req.file) employee.photoUrl = publicUrl("profiles", req.file.filename);

  await employee.save();
  const populated = await employee.populate("assignedVehicle", "vehicleNumber type");
  const { pinHash, ...rest } = populated.toObject();
  res.json({ success: true, employee: rest });
});

// Clears device binding so the employee can log in again from a new/replaced phone.
const resetDevice = asyncHandler(async (req, res) => {
  const employee = await Employee.findById(req.params.id);
  if (!employee) throw new ApiError(404, "Employee not found");

  employee.deviceId = null;
  employee.deviceBoundAt = null;
  employee.deviceModel = null;
  // Immediately invalidates any token already issued to the old device --
  // otherwise it would keep working (for admins, who skip the deviceId
  // check) or linger until natural expiry.
  employee.tokenVersion += 1;
  await employee.save();

  res.json({ success: true, message: "Device binding cleared. Employee can log in from a new device." });
});

// Issues a brand-new PIN, returned once. Use when an employee forgets their PIN.
const resetPin = asyncHandler(async (req, res) => {
  const employee = await Employee.findById(req.params.id);
  if (!employee) throw new ApiError(404, "Employee not found");

  const pin = randomPin();
  employee.pinHash = await bcrypt.hash(pin, PIN_SALT_ROUNDS);
  // A leaked/stolen token issued under the old PIN should not remain valid
  // just because it hasn't expired yet -- see requireAuth's tokenVersion check.
  employee.tokenVersion += 1;
  await employee.save();

  res.json({ success: true, newPin: pin });
});

// Permanently removes the employee and everything tied to them (attendance,
// fuel, leave, location history) rather than leaving orphaned records behind
// -- there's no undo. For a resigned employee whose payroll/attendance
// history still needs to be kept for records, use the Deactivate toggle
// (PATCH status=inactive) instead of this.
const deleteEmployee = asyncHandler(async (req, res) => {
  const employee = await Employee.findById(req.params.id);
  if (!employee) throw new ApiError(404, "Employee not found");

  if (employee._id.equals(req.employee._id)) {
    throw new ApiError(400, "You can't delete your own account while logged in as it.");
  }
  if (employee.role === "admin") {
    const otherAdmins = await Employee.countDocuments({ role: "admin", _id: { $ne: employee._id } });
    if (otherAdmins === 0) {
      throw new ApiError(400, "Can't delete the only remaining admin account.");
    }
  }

  await Promise.all([
    Attendance.deleteMany({ employee: employee._id }),
    FuelEntry.deleteMany({ employee: employee._id }),
    Leave.deleteMany({ employee: employee._id }),
    // A leave this employee reviewed (as admin) belongs to someone else --
    // only clear the reference to the deleted reviewer, don't delete it.
    Leave.updateMany({ reviewedBy: employee._id }, { $set: { reviewedBy: null } }),
    LocationPing.deleteMany({ employee: employee._id }),
    Vehicle.updateMany({ assignedTo: employee._id }, { $set: { assignedTo: null } }),
    // Best-effort: removes this employee's registered face data from
    // CompreFace too, so it's not left recognizable after the account
    // itself is gone. Never blocks the deletion if CompreFace is
    // unreachable -- see comprefaceService.deleteSubject.
    employee.faceRegistered ? comprefaceService.deleteSubject(employee.employeeCode) : Promise.resolve(),
  ]);

  if (employee.photoUrl) {
    const photoPath = path.join(UPLOAD_ROOT, employee.photoUrl.replace(/^\/uploads\//, ""));
    fs.unlink(photoPath, () => {}); // best-effort; a missing file isn't an error here
  }

  await employee.deleteOne();

  res.json({ success: true, message: `${employee.name} and all their records have been deleted.` });
});

module.exports = {
  createEmployee,
  listEmployees,
  getEmployee,
  updateEmployee,
  resetDevice,
  resetPin,
  deleteEmployee,
};
