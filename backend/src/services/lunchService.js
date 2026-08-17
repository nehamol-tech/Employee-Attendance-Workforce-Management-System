const { timeOnDate, minutesBetween } = require("../utils/dateUtil");

// Builds a Date for an admin-entered "HH:mm" (24-hour) lunch time on the
// given YYYY-MM-DD, interpreted in IST -- same convention as
// attendanceService.shiftBounds. Returns null when no time was entered.
function toLunchTime(dateStr, hhmm) {
  if (!hhmm) return null;
  return timeOnDate(dateStr, hhmm);
}

// Lunch In must not be earlier than Lunch Out. Either side may still be
// missing -- e.g. Lunch Out saved alone while the employee is still at
// lunch -- which is valid, not an ordering violation.
function isValidOrder(lunchOut, lunchIn) {
  if (!lunchOut || !lunchIn) return true;
  return lunchIn.getTime() >= lunchOut.getTime();
}

// Duration in minutes, only once both times are known; null otherwise.
function computeDuration(lunchOut, lunchIn) {
  if (!lunchOut || !lunchIn) return null;
  return minutesBetween(lunchOut, lunchIn);
}

module.exports = { toLunchTime, isValidOrder, computeDuration };
