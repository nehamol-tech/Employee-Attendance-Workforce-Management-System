const FuelEntry = require("../models/FuelEntry");
const Employee = require("../models/Employee");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const { publicUrl } = require("../middleware/upload");
const { toDateStr } = require("../utils/dateUtil");
const { computeExceptions } = require("../services/fuelReconciliationService");

function parseNum(value, label) {
  const n = Number(value);
  if (Number.isNaN(n)) throw new ApiError(400, `${label} must be a number`);
  return n;
}

const createFuelEntry = asyncHandler(async (req, res) => {
  const { lat, lng, odometerReading, odometerSource, ocrReading, litres, ratePerLitre, amount, billNumber } = req.body;
  const odometerFile = req.files?.odometerPhoto?.[0];
  const billFile = req.files?.billPhoto?.[0];

  if (odometerReading === undefined) throw new ApiError(400, "odometerReading is required");
  if (litres === undefined || ratePerLitre === undefined || amount === undefined) {
    throw new ApiError(400, "litres, ratePerLitre, and amount are required");
  }
  if (odometerSource === "photo" && !odometerFile) {
    throw new ApiError(400, "odometerPhoto is required when odometerSource is 'photo'");
  }

  // Vehicle comes from the employee's assignment, not a client-supplied field,
  // so an employee can't log fuel against a vehicle they aren't assigned to.
  const employee = await Employee.findById(req.employee._id);
  if (!employee.assignedVehicle) {
    throw new ApiError(400, "You have no vehicle assigned. Contact admin.");
  }

  const filledAt = new Date();
  const odoReading = parseNum(odometerReading, "odometerReading");
  const litresNum = parseNum(litres, "litres");
  const rateNum = parseNum(ratePerLitre, "ratePerLitre");
  const amountNum = parseNum(amount, "amount");
  const ocrNum = ocrReading !== undefined && ocrReading !== "" ? parseNum(ocrReading, "ocrReading") : null;

  const exceptions = await computeExceptions({
    employeeId: employee._id,
    vehicleId: employee.assignedVehicle,
    filledAt,
    odometerReading: odoReading,
    ocrReading: ocrNum,
    litres: litresNum,
    ratePerLitre: rateNum,
    amount: amountNum,
    billNumber: billNumber || null,
  });

  const entry = await FuelEntry.create({
    employee: employee._id,
    vehicle: employee.assignedVehicle,
    date: toDateStr(filledAt),
    filledAt,
    lat: lat !== undefined && lat !== "" ? parseNum(lat, "lat") : null,
    lng: lng !== undefined && lng !== "" ? parseNum(lng, "lng") : null,
    odometerReading: odoReading,
    odometerPhotoUrl: odometerFile ? publicUrl("odometer", odometerFile.filename) : null,
    odometerSource: odometerSource === "manual" ? "manual" : "photo",
    ocrReading: ocrNum,
    litres: litresNum,
    ratePerLitre: rateNum,
    amount: amountNum,
    billPhotoUrl: billFile ? publicUrl("bills", billFile.filename) : null,
    billNumber: billNumber || null,
    exceptions,
  });

  res.status(201).json({ success: true, fuelEntry: entry });
});

// Admin sees everyone (optionally filtered by employee/vehicle); employees see only their own.
const listFuelEntries = asyncHandler(async (req, res) => {
  const { from, to, vehicle, employee, hasExceptions } = req.query;
  const query = {};

  if (req.employee.role === "admin") {
    if (employee) query.employee = employee;
    if (vehicle) query.vehicle = vehicle;
  } else {
    query.employee = req.employee._id;
  }

  if (from || to) {
    query.date = {};
    if (from) query.date.$gte = from;
    if (to) query.date.$lte = to;
  }
  if (hasExceptions === "true") query["exceptions.0"] = { $exists: true };

  const entries = await FuelEntry.find(query)
    .populate("employee", "employeeCode name")
    .populate("vehicle", "vehicleNumber type")
    .sort({ filledAt: -1 });

  res.json({ success: true, fuelEntries: entries });
});

module.exports = { createFuelEntry, listFuelEntries };
