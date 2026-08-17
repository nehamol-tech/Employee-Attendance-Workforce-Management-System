// Unit test for the core business logic (attendance classification, monthly
// report totals, fuel reconciliation exceptions) using fabricated data --
// no MongoDB required. The DB-querying wrappers (generateMonthlyReport,
// computeExceptions) are thin fetch-then-delegate shims around the pure
// functions tested here (buildReport, evaluateExceptions), so exercising
// the pure functions is exercising the real logic, not a mock of it.
//
// Run with: node scripts/testEngine.js
process.env.SHIFT_START = "09:00";
process.env.SHIFT_END = "18:00";
process.env.LATE_GRACE_MINUTES = "10";
process.env.UNPAID_BREAK_MINUTES = "60";
process.env.PERMISSION_MONTHLY_CAP_MINUTES = "120";

const path = require("path");
const { buildReport } = require(path.join(__dirname, "../src/services/reportService"));
const { evaluateExceptions } = require(path.join(__dirname, "../src/services/fuelReconciliationService"));
const {
  computeLateMinutes,
  computeGrossMinutes,
  computeNetWorkingMinutes,
  deriveStatus,
  requiredShiftMinutes,
  BREAK_THRESHOLD_MINUTES,
  BREAK_MINUTES,
} = require(path.join(__dirname, "../src/services/attendanceService"));
const { monthDateRange, timeOnDate, minutesBetween } = require(path.join(__dirname, "../src/utils/dateUtil"));

let failures = 0;
function assert(condition, message) {
  if (condition) {
    console.log(`  OK  ${message}`);
  } else {
    failures += 1;
    console.log(`  FAIL  ${message}`);
  }
}

function attendanceDay(date, { punchInHHmm, punchOutHHmm, odoStart, odoEnd }) {
  const punchInTime = timeOnDate(date, punchInHHmm);
  const punchOutTime = timeOnDate(date, punchOutHHmm);
  const grossMinutes = computeGrossMinutes(punchInTime, punchOutTime);
  const workingMinutes = computeNetWorkingMinutes(grossMinutes);
  return {
    status: deriveStatus(workingMinutes, requiredShiftMinutes(date)),
    grossMinutes,
    workingMinutes,
    lateMinutes: computeLateMinutes(date, punchInTime),
    punchIn: { time: punchInTime, odometerReading: odoStart },
    punchOut: { time: punchOutTime, odometerReading: odoEnd },
  };
}

console.log("=== Monthly report engine: AADRIK-001, July 2026 (as of 24 Jul) ===\n");

const YEAR = 2026;
const MONTH = 7;
const TODAY = "2026-07-24";
const days = monthDateRange(YEAR, MONTH);

// Odometer runs as one continuous chain across the whole 1-24 Jul window
// (skipping the days with no attendance row) so the numbers stay internally
// consistent -- each present/half-day's punch-in reading equals the
// previous present day's punch-out reading.
const attendanceByDate = new Map();
attendanceByDate.set("2026-07-01", attendanceDay("2026-07-01", { punchInHHmm: "08:55", punchOutHHmm: "18:05", odoStart: 10000, odoEnd: 10040 })); // gross 550 (9h OT day)
attendanceByDate.set("2026-07-02", attendanceDay("2026-07-02", { punchInHHmm: "09:20", punchOutHHmm: "18:00", odoStart: 10040, odoEnd: 10080 })); // gross 520, 20 min late, 20 min short
attendanceByDate.set("2026-07-03", attendanceDay("2026-07-03", { punchInHHmm: "09:00", punchOutHHmm: "12:00", odoStart: 10080, odoEnd: 10110 })); // half-day, gross 180 (<6h, no break)
attendanceByDate.set("2026-07-04", attendanceDay("2026-07-04", { punchInHHmm: "09:00", punchOutHHmm: "18:00", odoStart: 10110, odoEnd: 10150 }));
// 5 Jul (Sun) -> week-off, no punch
attendanceByDate.set("2026-07-06", attendanceDay("2026-07-06", { punchInHHmm: "09:00", punchOutHHmm: "18:00", odoStart: 10150, odoEnd: 10190 }));
// 7 Jul (Tue) -> the one deliberate absence: no punch, no leave
attendanceByDate.set("2026-07-08", attendanceDay("2026-07-08", { punchInHHmm: "09:00", punchOutHHmm: "18:00", odoStart: 10190, odoEnd: 10230 }));
attendanceByDate.set("2026-07-09", attendanceDay("2026-07-09", { punchInHHmm: "09:00", punchOutHHmm: "18:00", odoStart: 10230, odoEnd: 10270 }));
// 10 Jul -> paid leave (no attendance row)
attendanceByDate.set("2026-07-11", attendanceDay("2026-07-11", { punchInHHmm: "09:00", punchOutHHmm: "18:00", odoStart: 10270, odoEnd: 10310 }));
// 12 Jul (Sun) -> week-off, no punch
attendanceByDate.set("2026-07-13", attendanceDay("2026-07-13", { punchInHHmm: "09:00", punchOutHHmm: "18:00", odoStart: 10310, odoEnd: 10350 })); // has a same-day approved permission below
attendanceByDate.set("2026-07-14", attendanceDay("2026-07-14", { punchInHHmm: "09:00", punchOutHHmm: "18:00", odoStart: 10350, odoEnd: 10390 }));
// 15 Jul -> holiday, no punch
attendanceByDate.set("2026-07-16", attendanceDay("2026-07-16", { punchInHHmm: "09:00", punchOutHHmm: "18:00", odoStart: 10390, odoEnd: 10430 }));
attendanceByDate.set("2026-07-17", attendanceDay("2026-07-17", { punchInHHmm: "09:00", punchOutHHmm: "18:00", odoStart: 10430, odoEnd: 10470 }));
attendanceByDate.set("2026-07-18", attendanceDay("2026-07-18", { punchInHHmm: "09:00", punchOutHHmm: "18:00", odoStart: 10470, odoEnd: 10510 }));
// 19 Jul (Sun) -> week-off, no punch
// 20 Jul -> unpaid leave
attendanceByDate.set("2026-07-21", attendanceDay("2026-07-21", { punchInHHmm: "09:00", punchOutHHmm: "18:00", odoStart: 10510, odoEnd: 10550 }));
attendanceByDate.set("2026-07-22", attendanceDay("2026-07-22", { punchInHHmm: "09:00", punchOutHHmm: "18:00", odoStart: 10550, odoEnd: 10590 }));
attendanceByDate.set("2026-07-23", attendanceDay("2026-07-23", { punchInHHmm: "09:00", punchOutHHmm: "18:00", odoStart: 10590, odoEnd: 10630 }));
attendanceByDate.set("2026-07-24", attendanceDay("2026-07-24", { punchInHHmm: "09:00", punchOutHHmm: "18:00", odoStart: 10630, odoEnd: 10670 }));
// 25-31 Jul left empty -> must be treated as "future", not absent

const leaveByDate = new Map([
  ["2026-07-10", { leaveCategory: "paid" }],
  ["2026-07-20", { leaveCategory: "unpaid" }],
]);

const permissionMinutesByDate = new Map([
  ["2026-07-13", minutesBetween(timeOnDate("2026-07-13", "14:00"), timeOnDate("2026-07-13", "16:00"))], // 120 min = the whole monthly cap
]);

const holidayDates = new Set(["2026-07-15"]);

const { totals } = buildReport({
  days,
  today: TODAY,
  weeklyOffDays: [0], // Sunday off
  attendanceByDate,
  leaveByDate,
  permissionMinutesByDate,
  holidayDates,
});

console.log(`Calendar days:    ${totals.calendarDays}`);
console.log(`Evaluated days:   ${totals.evaluatedDays}  (future: ${totals.futureDays})`);
console.log(`Scheduled work days: ${totals.scheduledWorkDays}`);
console.log(`Present:          ${totals.presentDays}`);
console.log(`Half-days:        ${totals.halfDays}`);
console.log(`Paid leave:       ${totals.paidLeaveDays}`);
console.log(`Unpaid leave:     ${totals.unpaidLeaveDays}`);
console.log(`Holidays:         ${totals.holidayDays}`);
console.log(`Week-offs:        ${totals.weekOffDays}`);
console.log(`Absent (no-show): ${totals.absentDays}`);
console.log(`Payable days:     ${totals.payableDays}`);
console.log(`LOP days:         ${totals.lopDays}`);
console.log(`Present/paidLeave/lop units: ${totals.presentUnits} / ${totals.paidLeaveUnits} / ${totals.lopUnits}`);
console.log(`Required: ${totals.requiredMinutes}  Credited(net): ${totals.creditedMinutes}  OT: ${totals.overtimeMinutes}  Shortfall: ${totals.shortfallMinutes}`);
console.log(`Late minutes:     ${totals.lateMinutes}   Permission: ${totals.permissionMinutes} (credited: ${totals.permissionCreditedMinutes})\n`);

// --- Rule 3: payable + lop = calendar days (asserted inside buildReport; re-check here too) ---
assert(totals.calendarDays === 31, "July has 31 calendar days");
assert(totals.evaluatedDays + totals.futureDays === totals.calendarDays, "evaluated + future = calendar days");
assert(totals.futureDays === 7, "25-31 Jul (7 days) are future, not counted absent");
assert(Math.abs(totals.payableDays + totals.lopDays - totals.calendarDays) < 1e-9, "RULE 3: payableDays + lopDays === calendarDays exactly (buildReport did not throw, confirming its own internal assertion also held)");

// --- Rule 2: present_units + paid_leave_units + lop_units = scheduled work days ---
assert(
  Math.abs(totals.presentUnits + totals.paidLeaveUnits + totals.lopUnits - totals.scheduledWorkDays) < 1e-9,
  "RULE 2: presentUnits + paidLeaveUnits + lopUnits === scheduledWorkDays exactly"
);
assert(totals.scheduledWorkDays === totals.evaluatedDays - totals.weekOffDays - totals.holidayDays, "scheduledWorkDays excludes week-offs and holidays from evaluated days");

// --- Attendance bucket sanity (unchanged from before) ---
assert(totals.presentDays === 16, "16 ordinary present days");
assert(totals.absentDays === 1, "exactly 1 unexplained absence (7 Jul)");
assert(totals.unpaidLeaveDays === 1, "exactly 1 unpaid leave day (20 Jul), counted toward LOP");
assert(totals.holidayDays === 1, "1 holiday (15 Jul) is payable, not absent");
assert(totals.weekOffDays === 3, "Sundays 5/12/19 Jul (up to 24th) count as week-off, not absent");
assert(totals.halfDays === 1, "1 half-day (3 Jul)");
assert(totals.lateMinutes === 10, "2 Jul: 20 min late minus 10 min grace = 10 min recorded");
assert(totals.permissionMinutes === 120, "13 Jul permission (14:00-16:00) contributes 120 raw minutes");

// --- Rule 4: unpaid break only deducted at >=6h gross presence ---
const jul1 = attendanceByDate.get("2026-07-01"); // gross 550 (9h10m) -> break deducted
const jul3 = attendanceByDate.get("2026-07-03"); // gross 180 (3h) -> no break
assert(jul1.grossMinutes === 550, "1 Jul gross presence is 550 min (08:55-18:05)");
assert(jul1.grossMinutes >= BREAK_THRESHOLD_MINUTES, "1 Jul gross presence crosses the 6h break threshold");
assert(jul1.workingMinutes === 550 - BREAK_MINUTES, `RULE 4: 1 Jul net working minutes has the ${BREAK_MINUTES}-min break deducted (550 -> ${jul1.workingMinutes})`);
assert(jul3.grossMinutes === 180, "3 Jul gross presence is 180 min (3h)");
assert(jul3.grossMinutes < BREAK_THRESHOLD_MINUTES, "3 Jul gross presence is under the 6h break threshold");
assert(jul3.workingMinutes === 180, "RULE 4: 3 Jul net working minutes has NO break deducted (under threshold)");

// --- Rule 1: OT and shortfall, day-wise, never netted ---
// 1 Jul: gross 550 vs required 540 -> 10 min OT, 0 shortfall.
// 2 Jul: gross 520 vs required 540 -> 0 OT, 20 min shortfall.
// These two days must NOT cancel out in the monthly totals.
const jul1Row = { grossMinutes: jul1.grossMinutes, required: requiredShiftMinutes("2026-07-01") };
const jul2 = attendanceByDate.get("2026-07-02");
const jul2Required = requiredShiftMinutes("2026-07-02");
assert(jul1Row.grossMinutes - jul1Row.required === 10, "1 Jul is 10 min over its requirement (gross basis)");
assert(jul2Required - jul2.grossMinutes === 20, "2 Jul is 20 min under its requirement (gross basis)");
assert(totals.overtimeMinutes >= 10, "RULE 1: monthly overtime total includes 1 Jul's 10 min (not cancelled by 2 Jul's shortfall)");
assert(totals.shortfallMinutes >= 20, "RULE 1: monthly shortfall total includes 2 Jul's 20 min (not cancelled by 1 Jul's overtime)");
// 3 Jul half-day (180 min gross vs 540 required) contributes a further 360 min shortfall,
// and 7 Jul absence contributes a full 540 min shortfall.
assert(totals.shortfallMinutes === 20 + 360 + 540, `RULE 1: shortfall total is exactly the sum of each day's own deficit (2+3+7 Jul) = ${20 + 360 + 540}, got ${totals.shortfallMinutes}`);
assert(totals.overtimeMinutes === 10, `RULE 1: overtime total is exactly 1 Jul's 10 min, got ${totals.overtimeMinutes}`);

// --- Rule 5: permission credited toward the day, within the monthly cap ---
// 13 Jul had a full-attendance day (gross 540 = required, so 0 shortfall already)
// plus a 120-min approved permission -- since there was no shortfall to reduce,
// and permission must never manufacture overtime, 13 Jul contributes 0/0.
assert(totals.permissionCreditedMinutes === 120, "RULE 5: the 120 min permission on 13 Jul was credited (well within the 120 min monthly cap)");
assert(totals.overtimeMinutes === 10, "RULE 5: permission credit did not manufacture extra overtime on 13 Jul");

console.log("\n=== Rule 5 isolated: permission reduces a real shortfall, and the monthly cap bites ===\n");
{
  // A tiny fabricated 2-day month: one day is short by 90 min, with a 90-min
  // approved permission that fully covers it (credited, shortfall -> 0);
  // a second short day the same month has 60 min approved permission but
  // the monthly cap (120) is already used up by the first day's 90 min, so
  // only the remaining 30 min can be credited -- the other 30 min of
  // approved permission does NOT reduce that day's shortfall.
  const miniDays = ["2026-08-03", "2026-08-04"]; // Mon, Tue -- both scheduled work days
  const miniAttendance = new Map([
    ["2026-08-03", { status: "present", grossMinutes: 450, workingMinutes: 450, lateMinutes: 0, punchIn: {}, punchOut: {} }], // 540 required - 450 = 90 short
    ["2026-08-04", { status: "present", grossMinutes: 480, workingMinutes: 480, lateMinutes: 0, punchIn: {}, punchOut: {} }], // 540 required - 480 = 60 short
  ]);
  const miniPermission = new Map([
    ["2026-08-03", 90],
    ["2026-08-04", 60],
  ]);
  const { totals: miniTotals } = buildReport({
    days: miniDays,
    today: "2026-08-04",
    weeklyOffDays: [0],
    attendanceByDate: miniAttendance,
    leaveByDate: new Map(),
    permissionMinutesByDate: miniPermission,
    holidayDates: new Set(),
  });

  assert(miniTotals.permissionMinutes === 150, "raw approved permission across the 2 days is 150 min (90+60)");
  assert(miniTotals.permissionCreditedMinutes === 120, "RULE 5: only 120 min (the monthly cap) is actually credited, not the full 150");
  assert(
    Math.abs(miniTotals.payableDays + miniTotals.lopDays - miniTotals.calendarDays) < 1e-9,
    "RULE 3 (mini): still holds under the permission-cap scenario"
  );
  assert(
    Math.abs(miniTotals.presentUnits + miniTotals.paidLeaveUnits + miniTotals.lopUnits - miniTotals.scheduledWorkDays) < 1e-9,
    "RULE 2 (mini): still holds under the permission-cap scenario"
  );
  // Day 1: 90 min shortfall fully credited by its own 90 min permission -> 0 left.
  // Day 2: 60 min shortfall, but only 30 min of budget remains (120 - 90 used on day 1) -> 30 min shortfall remains.
  assert(miniTotals.shortfallMinutes === 30, `day 1 shortfall fully absorbed, day 2 has 30 min left uncredited (cap exhausted) -- got ${miniTotals.shortfallMinutes}`);
}

console.log("\n=== Fuel reconciliation engine ===\n");

const vehicle = { tankCapacityLitres: 45 };
const attendance08Jul = attendanceByDate.get("2026-07-08"); // punchIn 10190, punchOut 10230

// Clean fill: a steady 20 km/l history, candidate fill continues the same
// rate, sits inside that day's punch bracket, OCR/amount/bill all agree.
const steadyHistory = [
  { odometerReading: 10000, litres: 5 }, // most recent before the candidate
  { odometerReading: 9900, litres: 5 },
  { odometerReading: 9800, litres: 5 },
];
const cleanExceptions = evaluateExceptions({
  odometerReading: 10100, // +100 km on 5 L = 20 km/l, matches history exactly
  ocrReading: 10100,
  litres: 5,
  ratePerLitre: 100,
  amount: 5 * 100,
  previousFill: steadyHistory[0],
  recentFills: steadyHistory,
  attendanceForDay: { punchIn: { odometerReading: 10095 }, punchOut: { odometerReading: 10105 } },
  vehicle,
  duplicateBill: false,
});
assert(cleanExceptions.length === 0, "a clean, in-bracket fill at steady km/l produces zero exceptions");

// Planted anomaly: odometer inflated 60km past the 8 Jul punch-out bracket (10230),
// and OCR disagrees with the typed value.
const anomalyExceptions = evaluateExceptions({
  odometerReading: 10290,
  ocrReading: 10231,
  litres: 4.5,
  ratePerLitre: 102,
  amount: 4.5 * 102,
  previousFill: { odometerReading: 10145, litres: 5.5 },
  recentFills: [
    { odometerReading: 10145, litres: 5.5 },
    { odometerReading: 10005, litres: 4.0 },
  ],
  attendanceForDay: attendance08Jul,
  vehicle,
  duplicateBill: false,
});
anomalyExceptions.forEach((e) => console.log(`  [${e.severity.toUpperCase()}] ${e.code}: ${e.message}`));
assert(anomalyExceptions.some((e) => e.code === "ODO_RECON_MISMATCH"), "inflated odometer trips ODO_RECON_MISMATCH");
assert(anomalyExceptions.some((e) => e.code === "OCR_MISMATCH"), "OCR/typed disagreement trips OCR_MISMATCH");

// Odometer rollback.
const rollbackExceptions = evaluateExceptions({
  odometerReading: 10100,
  ocrReading: null,
  litres: 4,
  ratePerLitre: 102,
  amount: 4 * 102,
  previousFill: { odometerReading: 10230, litres: 4.5 },
  recentFills: [{ odometerReading: 10230, litres: 4.5 }],
  attendanceForDay: null,
  vehicle,
  duplicateBill: false,
});
assert(rollbackExceptions.some((e) => e.code === "ODO_ROLLBACK"), "odometer reading below the previous fill trips ODO_ROLLBACK");

// Tank capacity exceeded.
const overfillExceptions = evaluateExceptions({
  odometerReading: 10500,
  ocrReading: null,
  litres: 50,
  ratePerLitre: 102,
  amount: 50 * 102,
  previousFill: null,
  recentFills: [],
  attendanceForDay: null,
  vehicle,
  duplicateBill: false,
});
assert(overfillExceptions.some((e) => e.code === "TANK_CAPACITY_EXCEEDED"), "50 L against a 45 L tank trips TANK_CAPACITY_EXCEEDED");

// Duplicate bill.
const dupExceptions = evaluateExceptions({
  odometerReading: 10600,
  ocrReading: null,
  litres: 4,
  ratePerLitre: 102,
  amount: 4 * 102,
  previousFill: null,
  recentFills: [],
  attendanceForDay: null,
  vehicle,
  duplicateBill: true,
});
assert(dupExceptions.some((e) => e.code === "DUPLICATE_BILL"), "a reused bill number trips DUPLICATE_BILL");

console.log(`\n${failures === 0 ? "All checks passed." : `${failures} check(s) FAILED.`}\n`);
process.exit(failures === 0 ? 0 : 1);
