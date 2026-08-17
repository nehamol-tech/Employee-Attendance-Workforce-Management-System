const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const { generateMonthlyReport, generateFleetMonthlyReport } = require("../services/reportService");
const FuelEntry = require("../models/FuelEntry");

function parseYearMonth(query) {
  const year = Number(query.year);
  const month = Number(query.month);
  if (!year || !month || month < 1 || month > 12) {
    throw new ApiError(400, "year and month (1-12) query params are required");
  }
  return { year, month };
}

// Admin can pass ?employee=<id>; an employee always gets their own report.
const getEmployeeReport = asyncHandler(async (req, res) => {
  const { year, month } = parseYearMonth(req.query);
  const employeeId = req.employee.role === "admin" && req.query.employee ? req.query.employee : req.employee._id;

  const report = await generateMonthlyReport(employeeId, year, month);
  res.json({ success: true, report });
});

const getFleetReport = asyncHandler(async (req, res) => {
  const { year, month } = parseYearMonth(req.query);
  const reports = await generateFleetMonthlyReport(year, month);
  res.json({ success: true, reports });
});

const getFuelSummary = asyncHandler(async (req, res) => {
  const { year, month } = parseYearMonth(req.query);
  const from = `${year}-${String(month).padStart(2, "0")}-01`;
  const toDate = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const to = `${year}-${String(month).padStart(2, "0")}-${String(toDate).padStart(2, "0")}`;

  const entries = await FuelEntry.find({ date: { $gte: from, $lte: to } })
    .populate("vehicle", "vehicleNumber type")
    .populate("employee", "employeeCode name")
    .sort({ vehicle: 1, filledAt: 1 });

  const byVehicle = new Map();
  for (const e of entries) {
    const key = e.vehicle._id.toString();
    if (!byVehicle.has(key)) {
      byVehicle.set(key, {
        vehicle: { id: e.vehicle._id, vehicleNumber: e.vehicle.vehicleNumber, type: e.vehicle.type },
        fills: 0,
        totalLitres: 0,
        totalAmount: 0,
        totalDistanceKm: 0,
        exceptionCount: 0,
        entries: [],
      });
    }
    const bucket = byVehicle.get(key);
    bucket.fills += 1;
    bucket.totalLitres += e.litres;
    bucket.totalAmount += e.amount;
    bucket.exceptionCount += e.exceptions.length;
    bucket.entries.push(e);
  }

  const summary = [];
  for (const bucket of byVehicle.values()) {
    const sorted = bucket.entries;
    let totalDistanceKm = 0;
    for (let i = 1; i < sorted.length; i++) {
      totalDistanceKm += Math.max(0, sorted[i].odometerReading - sorted[i - 1].odometerReading);
    }
    summary.push({
      vehicle: bucket.vehicle,
      fills: bucket.fills,
      totalLitres: Number(bucket.totalLitres.toFixed(2)),
      totalAmount: Number(bucket.totalAmount.toFixed(2)),
      totalDistanceKm: Number(totalDistanceKm.toFixed(1)),
      avgKmpl: totalDistanceKm > 0 && bucket.totalLitres > 0 ? Number((totalDistanceKm / bucket.totalLitres).toFixed(2)) : null,
      exceptionCount: bucket.exceptionCount,
      entries: bucket.entries,
    });
  }

  res.json({ success: true, year, month, summary });
});

module.exports = { getEmployeeReport, getFleetReport, getFuelSummary };
