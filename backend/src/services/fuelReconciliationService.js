const FuelEntry = require("../models/FuelEntry");
const Attendance = require("../models/Attendance");
const Vehicle = require("../models/Vehicle");
const { toDateStr } = require("../utils/dateUtil");

const OCR_TOLERANCE_KM = 5;
const KMPL_DEVIATION_PCT = 0.15;
const KMPL_ROLLING_WINDOW = 5;
const AMOUNT_TOLERANCE_RUPEES = 1;
const ODO_BRACKET_TOLERANCE_KM = 2;

// Pure fraud/data-entry checks against one candidate fuel entry. No DB
// access here -- `previousFill`, `recentFills`, `attendanceForDay`,
// `vehicle`, and `duplicateBill` are all pre-fetched by the caller -- so
// this can be unit tested with fabricated inputs. Nothing here blocks
// saving the entry: exceptions are logged for the monthly report/admin
// review, not hard failures, since a false positive (e.g. a genuinely long
// detour) shouldn't stop an employee from logging fuel.
function evaluateExceptions({
  odometerReading,
  ocrReading,
  litres,
  ratePerLitre,
  amount,
  previousFill,
  recentFills,
  attendanceForDay,
  vehicle,
  duplicateBill,
}) {
  const exceptions = [];

  // 1. OCR vs typed mismatch
  if (ocrReading !== null && ocrReading !== undefined) {
    if (Math.abs(ocrReading - odometerReading) > OCR_TOLERANCE_KM) {
      exceptions.push({
        code: "OCR_MISMATCH",
        severity: "medium",
        message: `OCR read ${ocrReading} km but ${odometerReading} km was entered`,
      });
    }
  }

  // 2. Amount = litres x rate
  const expectedAmount = litres * ratePerLitre;
  if (Math.abs(amount - expectedAmount) > AMOUNT_TOLERANCE_RUPEES) {
    exceptions.push({
      code: "AMOUNT_MISMATCH",
      severity: "medium",
      message: `Amount ₹${amount} does not equal litres × rate (₹${expectedAmount.toFixed(2)})`,
    });
  }

  // 3. Duplicate bill number for this vehicle
  if (duplicateBill) {
    exceptions.push({
      code: "DUPLICATE_BILL",
      severity: "high",
      message: `Bill number already recorded for this vehicle`,
    });
  }

  // 4. Previous fill for this vehicle: rollback + kmpl deviation
  if (previousFill) {
    if (odometerReading <= previousFill.odometerReading) {
      exceptions.push({
        code: "ODO_ROLLBACK",
        severity: "high",
        message: `Odometer ${odometerReading} km is not greater than the previous fill's ${previousFill.odometerReading} km`,
      });
    } else {
      const distanceKm = odometerReading - previousFill.odometerReading;
      const kmpl = distanceKm / litres;

      // recentFills is sorted newest-first and includes previousFill as
      // element 0; consecutive pairs give each fill's own km/l.
      const kmplHistory = [];
      for (let i = 0; i < recentFills.length - 1; i++) {
        const d = recentFills[i].odometerReading - recentFills[i + 1].odometerReading;
        if (d > 0 && recentFills[i].litres > 0) kmplHistory.push(d / recentFills[i].litres);
      }

      if (kmplHistory.length > 0) {
        const avgKmpl = kmplHistory.reduce((a, b) => a + b, 0) / kmplHistory.length;
        const deviation = (kmpl - avgKmpl) / avgKmpl;
        if (Math.abs(deviation) > KMPL_DEVIATION_PCT) {
          exceptions.push({
            code: "KMPL_DEVIATION",
            severity: "medium",
            message: `${kmpl.toFixed(2)} km/l vs rolling average ${avgKmpl.toFixed(2)} km/l (${(deviation * 100).toFixed(1)}%)`,
          });
        }
      }
    }
  }

  // 5. Bracket check: fill odometer must sit between this employee's punch-in
  // and punch-out odometer readings for the day of the fill. Both are
  // optional on attendance now (most employees don't use a company vehicle),
  // so this only runs when both were actually recorded that day.
  if (
    attendanceForDay?.punchIn?.odometerReading != null &&
    attendanceForDay?.punchOut?.odometerReading != null
  ) {
    const lo = attendanceForDay.punchIn.odometerReading - ODO_BRACKET_TOLERANCE_KM;
    const hi = attendanceForDay.punchOut.odometerReading + ODO_BRACKET_TOLERANCE_KM;
    if (odometerReading < lo || odometerReading > hi) {
      exceptions.push({
        code: "ODO_RECON_MISMATCH",
        severity: "high",
        message: `Fill reading ${odometerReading} km falls outside the day's punch-in/out range (${attendanceForDay.punchIn.odometerReading}–${attendanceForDay.punchOut.odometerReading} km)`,
      });
    }
  }

  // 6. Tank capacity
  if (vehicle?.tankCapacityLitres && litres > vehicle.tankCapacityLitres) {
    exceptions.push({
      code: "TANK_CAPACITY_EXCEEDED",
      severity: "high",
      message: `${litres} L exceeds this vehicle's ${vehicle.tankCapacityLitres} L tank capacity`,
    });
  }

  return exceptions;
}

// DB-fetching wrapper around evaluateExceptions -- this is what controllers call.
async function computeExceptions({
  employeeId,
  vehicleId,
  filledAt,
  odometerReading,
  ocrReading,
  litres,
  ratePerLitre,
  amount,
  billNumber,
}) {
  const [duplicateBill, previousFill, recentFills, attendanceForDay, vehicle] = await Promise.all([
    billNumber ? FuelEntry.findOne({ vehicle: vehicleId, billNumber }) : null,
    FuelEntry.findOne({ vehicle: vehicleId, filledAt: { $lt: filledAt } }).sort({ filledAt: -1 }),
    FuelEntry.find({ vehicle: vehicleId, filledAt: { $lt: filledAt } })
      .sort({ filledAt: -1 })
      .limit(KMPL_ROLLING_WINDOW),
    Attendance.findOne({ employee: employeeId, date: toDateStr(filledAt) }),
    Vehicle.findById(vehicleId),
  ]);

  return evaluateExceptions({
    odometerReading,
    ocrReading,
    litres,
    ratePerLitre,
    amount,
    previousFill,
    recentFills,
    attendanceForDay,
    vehicle,
    duplicateBill: !!duplicateBill,
  });
}

module.exports = { computeExceptions, evaluateExceptions };
