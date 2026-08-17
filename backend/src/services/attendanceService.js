const { timeOnDate, minutesBetween } = require("../utils/dateUtil");

// An unpaid break is only deducted once gross presence reaches this many
// minutes -- someone present for 3 hours isn't assumed to have taken a
// lunch break, so nothing is subtracted from their gross time.
const BREAK_THRESHOLD_MINUTES = 6 * 60;
// How much unpaid break to deduct once the threshold is crossed. Not given
// by a specific rule number, defaulted to a 60-minute lunch break -- tune
// via UNPAID_BREAK_MINUTES in .env if the real policy differs.
const BREAK_MINUTES = Number(process.env.UNPAID_BREAK_MINUTES || 60);

function shiftBounds(dateStr) {
  // Official working start time is 10:00 AM -- this default (used only when
  // SHIFT_START is unset) must stay in sync with SHIFT_START in .env.
  const start = timeOnDate(dateStr, process.env.SHIFT_START || "10:00");
  const end = timeOnDate(dateStr, process.env.SHIFT_END || "18:00");
  return { start, end };
}

function requiredShiftMinutes(dateStr) {
  const { start, end } = shiftBounds(dateStr);
  return minutesBetween(start, end);
}

function computeLateMinutes(dateStr, punchInTime) {
  const { start } = shiftBounds(dateStr);
  // No grace period -- lateness is counted from the shift start time itself
  // (this default, used only when LATE_GRACE_MINUTES is unset, must stay in
  // sync with LATE_GRACE_MINUTES in .env).
  const grace = Number(process.env.LATE_GRACE_MINUTES || 0);
  const rawLate = minutesBetween(start, punchInTime);
  return Math.max(0, rawLate - grace);
}

// Raw punch-out minus punch-in, with no break deduction applied yet.
function computeGrossMinutes(punchInTime, punchOutTime) {
  return minutesBetween(punchInTime, punchOutTime);
}

// Net/credited minutes: the unpaid break is deducted only when gross
// presence is >= BREAK_THRESHOLD_MINUTES (6h). Below that, the employee is
// credited for their full gross time -- e.g. someone present 4 hours isn't
// assumed to have broken for lunch.
function computeNetWorkingMinutes(grossMinutes) {
  if (grossMinutes >= BREAK_THRESHOLD_MINUTES) {
    return Math.max(0, grossMinutes - BREAK_MINUTES);
  }
  return grossMinutes;
}

// Half-day if the employee worked less than half the scheduled shift; otherwise present.
function deriveStatus(workingMinutes, requiredMinutes) {
  return workingMinutes < requiredMinutes / 2 ? "half-day" : "present";
}

module.exports = {
  BREAK_THRESHOLD_MINUTES,
  BREAK_MINUTES,
  shiftBounds,
  requiredShiftMinutes,
  computeLateMinutes,
  computeGrossMinutes,
  computeNetWorkingMinutes,
  deriveStatus,
};
