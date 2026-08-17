const Employee = require("../models/Employee");
const Attendance = require("../models/Attendance");
const Leave = require("../models/Leave");
const Holiday = require("../models/Holiday");
const { monthDateRange, dayOfWeek, dateRange, minutesBetween, timeOnDate, todayStr } = require("../utils/dateUtil");
const { requiredShiftMinutes } = require("./attendanceService");

// Approved permission only offsets a day's shortfall up to this many minutes
// per employee per month -- rule: "permission credited toward the day,
// within the monthly cap." Tune via PERMISSION_MONTHLY_CAP_MINUTES in .env.
const PERMISSION_MONTHLY_CAP_MINUTES = Number(process.env.PERMISSION_MONTHLY_CAP_MINUTES || 120);

// Every evaluated day of the month resolves to exactly one bucket carrying a
// payable/LOP (loss-of-pay) split that always sums to 1. That invariant
// (payableFraction + lopFraction === 1 for every evaluated day) is what makes
// "payable days + LOP days = calendar days" hold at the monthly total (see
// the future-day handling in buildReport for the other half of that identity).
function classifyDay({ isWeekOff, isHoliday, attendance, approvedLeaveOnDay }) {
  if (attendance?.status === "present") {
    return { bucket: "present", payableFraction: 1, lopFraction: 0 };
  }
  if (attendance?.status === "half-day") {
    return { bucket: "half-day", payableFraction: 0.5, lopFraction: 0.5 };
  }
  if (approvedLeaveOnDay) {
    if (approvedLeaveOnDay.leaveCategory === "unpaid") {
      return { bucket: "unpaid-leave", payableFraction: 0, lopFraction: 1 };
    }
    return { bucket: "paid-leave", payableFraction: 1, lopFraction: 0 };
  }
  if (isHoliday) {
    return { bucket: "holiday", payableFraction: 1, lopFraction: 0 };
  }
  if (isWeekOff) {
    return { bucket: "week-off", payableFraction: 1, lopFraction: 0 };
  }
  return { bucket: "absent", payableFraction: 0, lopFraction: 1 };
}

// present/paid-leave/lop "units" for the scheduled-work-days identity
// (present_units + paid_leave_units + lop_units === scheduled_working_days).
// Holiday and week-off days are deliberately excluded -- they aren't
// scheduled working days -- so they contribute to none of the three units.
function scheduleUnitsFor(bucket) {
  switch (bucket) {
    case "present":
      return { isScheduledWorkDay: true, presentUnit: 1, paidLeaveUnit: 0, lopUnit: 0 };
    case "half-day":
      return { isScheduledWorkDay: true, presentUnit: 0.5, paidLeaveUnit: 0, lopUnit: 0.5 };
    case "paid-leave":
      return { isScheduledWorkDay: true, presentUnit: 0, paidLeaveUnit: 1, lopUnit: 0 };
    case "unpaid-leave":
    case "absent":
      return { isScheduledWorkDay: true, presentUnit: 0, paidLeaveUnit: 0, lopUnit: 1 };
    default: // holiday, week-off
      return { isScheduledWorkDay: false, presentUnit: 0, paidLeaveUnit: 0, lopUnit: 0 };
  }
}

// Pure computation: no DB access, so it can be unit tested with fabricated
// inputs. `attendanceByDate`/`leaveByDate`/`permissionMinutesByDate`/
// `holidayDates` are plain Maps/Sets keyed by YYYY-MM-DD, already fetched by
// the caller. `weeklyOffDays` is the employee's array of JS day-of-week
// numbers (0=Sun..6=Sat). `days` must be in ascending date order -- the
// monthly permission cap is applied chronologically as the loop runs.
function buildReport({ days, today, weeklyOffDays, attendanceByDate, leaveByDate, permissionMinutesByDate, holidayDates }) {
  const dayRows = [];
  const totals = {
    calendarDays: days.length,
    evaluatedDays: 0,
    futureDays: 0,
    scheduledWorkDays: 0,
    payableDays: 0,
    lopDays: 0,
    presentUnits: 0,
    paidLeaveUnits: 0,
    lopUnits: 0,
    presentDays: 0,
    halfDays: 0,
    paidLeaveDays: 0,
    unpaidLeaveDays: 0,
    holidayDays: 0,
    weekOffDays: 0,
    absentDays: 0,
    requiredMinutes: 0,
    creditedMinutes: 0,
    overtimeMinutes: 0,
    shortfallMinutes: 0,
    lateMinutes: 0,
    permissionMinutes: 0,
    permissionCreditedMinutes: 0,
  };

  // Chronological budget for rule 5's monthly permission cap -- decremented
  // day by day as approved permission is credited, so the cap is enforced
  // across the whole month rather than per request.
  let permissionCreditBudget = PERMISSION_MONTHLY_CAP_MINUTES;

  for (const date of days) {
    if (date > today) {
      // Future days haven't happened, so they can't be "absent" -- but they
      // also haven't happened, so they can't be excluded from calendarDays
      // either. Counting them as fully payable (not yet a violation) is what
      // makes payableDays + lopDays === calendarDays hold exactly, even for
      // a report run mid-month, without lying about anyone's absence.
      totals.futureDays += 1;
      totals.payableDays += 1;
      dayRows.push({
        date,
        bucket: "future",
        payableFraction: 1,
        lopFraction: 0,
        requiredMinutes: 0,
        creditedMinutes: 0,
        overtimeMinutes: 0,
        shortfallMinutes: 0,
        lateMinutes: 0,
        permissionMinutes: 0,
        permissionCreditedMinutes: 0,
        punchedIn: false,
        punchedOut: false,
      });
      continue;
    }

    const attendance = attendanceByDate.get(date) || null;
    const isWeekOff = weeklyOffDays.includes(dayOfWeek(date));
    const isHoliday = holidayDates.has(date);
    const approvedLeaveOnDay = leaveByDate.get(date) || null;

    const { bucket, payableFraction, lopFraction } = classifyDay({
      isWeekOff,
      isHoliday,
      attendance,
      approvedLeaveOnDay,
    });

    totals.evaluatedDays += 1;

    const { isScheduledWorkDay, presentUnit, paidLeaveUnit, lopUnit } = scheduleUnitsFor(bucket);

    // requiredMinutes (for the OT/shortfall pair) is gated on the day
    // actually being attendance-relevant -- present, half-day, or an
    // unexcused absence. It is deliberately NOT set for paid/unpaid leave,
    // holiday, or week-off: those days already have their own accounting
    // via payableFraction/lopFraction and the rule-2 units below, so giving
    // them a minute-level "shortfall" too would just double-count the same
    // fact in two metrics.
    const attendanceRelevant = bucket === "present" || bucket === "half-day" || bucket === "absent";
    const requiredMinutes = attendanceRelevant ? requiredShiftMinutes(date) : 0;

    // grossMinutes (raw punch-out minus punch-in) is what OT/shortfall are
    // measured against, NOT the break-deducted net -- requiredMinutes is a
    // gross shift span (e.g. 9am-6pm) that already has the lunch break
    // built into it, so comparing net-of-break against it would show a
    // permanent false "shortfall" on every single fully-worked day.
    const grossMinutes = attendance ? attendance.grossMinutes || 0 : 0;
    // creditedMinutes stays net-of-break: this is the "hours worked" figure
    // shown to the employee/payroll, distinct from the gross figure used
    // for the OT/shortfall comparison above.
    const creditedMinutes = attendance ? attendance.workingMinutes : 0;
    const lateMinutes = attendance ? attendance.lateMinutes : 0;
    const permissionMinutes = permissionMinutesByDate.get(date) || 0;

    // Rule 5: approved permission credits toward the day, capped across the
    // month. It can only ever reduce/eliminate that day's shortfall -- it
    // must never manufacture overtime, so overtime below is deliberately
    // computed against the *un*credited requiredMinutes, not this effective
    // (reduced) figure.
    const permissionCredited = Math.min(permissionMinutes, Math.max(0, permissionCreditBudget));
    permissionCreditBudget -= permissionCredited;
    const effectiveRequiredMinutes = Math.max(0, requiredMinutes - permissionCredited);

    // Rule 1: overtime and shortfall are both clamped to >=0 *before* being
    // added to their monthly totals, so a short day can never cancel out a
    // long day (or vice versa) in the monthly figures -- each day
    // contributes to at most one of the two totals, never both, and never a
    // negative amount to either.
    const overtimeMinutes = Math.max(0, grossMinutes - requiredMinutes);
    const shortfallMinutes = Math.max(0, effectiveRequiredMinutes - grossMinutes);

    dayRows.push({
      date,
      bucket,
      payableFraction,
      lopFraction,
      requiredMinutes,
      creditedMinutes,
      overtimeMinutes,
      shortfallMinutes,
      lateMinutes,
      permissionMinutes,
      permissionCreditedMinutes: permissionCredited,
      punchedIn: !!attendance?.punchIn,
      punchedOut: !!attendance?.punchOut,
    });

    totals.payableDays += payableFraction;
    totals.lopDays += lopFraction;
    if (isScheduledWorkDay) totals.scheduledWorkDays += 1;
    totals.presentUnits += presentUnit;
    totals.paidLeaveUnits += paidLeaveUnit;
    totals.lopUnits += lopUnit;
    totals.requiredMinutes += requiredMinutes;
    totals.creditedMinutes += creditedMinutes;
    totals.overtimeMinutes += overtimeMinutes;
    totals.shortfallMinutes += shortfallMinutes;
    totals.lateMinutes += lateMinutes;
    totals.permissionMinutes += permissionMinutes;
    totals.permissionCreditedMinutes += permissionCredited;

    if (bucket === "present") totals.presentDays += 1;
    else if (bucket === "half-day") totals.halfDays += 1;
    else if (bucket === "paid-leave") totals.paidLeaveDays += 1;
    else if (bucket === "unpaid-leave") totals.unpaidLeaveDays += 1;
    else if (bucket === "holiday") totals.holidayDays += 1;
    else if (bucket === "week-off") totals.weekOffDays += 1;
    else if (bucket === "absent") totals.absentDays += 1;
  }

  // Rule 3: payable_days + lop_days must equal calendar_days.
  if (Math.abs(totals.payableDays + totals.lopDays - totals.calendarDays) > 1e-9) {
    throw new Error(
      `Report invariant violated: payableDays (${totals.payableDays}) + lopDays (${totals.lopDays}) ` +
        `!== calendarDays (${totals.calendarDays})`
    );
  }

  // Rule 2: present_units + paid_leave_units + lop_units must equal the scheduled working days.
  if (Math.abs(totals.presentUnits + totals.paidLeaveUnits + totals.lopUnits - totals.scheduledWorkDays) > 1e-9) {
    throw new Error(
      `Report invariant violated: presentUnits (${totals.presentUnits}) + paidLeaveUnits (${totals.paidLeaveUnits}) ` +
        `+ lopUnits (${totals.lopUnits}) !== scheduledWorkDays (${totals.scheduledWorkDays})`
    );
  }

  return { dayRows, totals };
}

async function generateMonthlyReport(employeeId, year, month) {
  const employee = await Employee.findById(employeeId);
  if (!employee) throw new Error("Employee not found");

  const days = monthDateRange(year, month);
  const firstDay = days[0];
  const lastDay = days[days.length - 1];

  const [attendanceRecords, approvedLeaves, approvedPermissions, holidays] = await Promise.all([
    Attendance.find({ employee: employeeId, date: { $gte: firstDay, $lte: lastDay } }),
    Leave.find({
      employee: employeeId,
      type: "leave",
      status: "approved",
      fromDate: { $lte: lastDay },
      toDate: { $gte: firstDay },
    }),
    Leave.find({
      employee: employeeId,
      type: "permission",
      status: "approved",
      date: { $gte: firstDay, $lte: lastDay },
    }),
    Holiday.find({ date: { $gte: firstDay, $lte: lastDay } }),
  ]);

  const attendanceByDate = new Map(attendanceRecords.map((a) => [a.date, a]));
  const holidayDates = new Set(holidays.map((h) => h.date));

  // Expand each approved leave range into individual in-month dates.
  const leaveByDate = new Map();
  for (const leave of approvedLeaves) {
    for (const d of dateRange(leave.fromDate, leave.toDate)) {
      if (d >= firstDay && d <= lastDay) leaveByDate.set(d, leave);
    }
  }

  const permissionMinutesByDate = new Map();
  for (const p of approvedPermissions) {
    const mins = minutesBetween(timeOnDate(p.date, p.fromTime), timeOnDate(p.date, p.toTime));
    permissionMinutesByDate.set(p.date, (permissionMinutesByDate.get(p.date) || 0) + mins);
  }

  const { dayRows, totals } = buildReport({
    days,
    today: todayStr(),
    weeklyOffDays: employee.weeklyOffDays,
    attendanceByDate,
    leaveByDate,
    permissionMinutesByDate,
    holidayDates,
  });

  return {
    employee: {
      id: employee._id,
      employeeCode: employee.employeeCode,
      name: employee.name,
    },
    year,
    month,
    days: dayRows,
    totals,
  };
}

async function generateFleetMonthlyReport(year, month) {
  const employees = await Employee.find({ role: "employee", status: "active" }).sort({ employeeCode: 1 });
  const reports = [];
  for (const e of employees) {
    reports.push(await generateMonthlyReport(e._id, year, month));
  }
  return reports;
}

module.exports = {
  generateMonthlyReport,
  generateFleetMonthlyReport,
  buildReport,
  classifyDay,
  PERMISSION_MONTHLY_CAP_MINUTES,
};
