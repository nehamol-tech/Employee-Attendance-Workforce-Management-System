const TIMEZONE = "Asia/Kolkata";

// Formats any Date as YYYY-MM-DD in the company's local timezone, regardless
// of what timezone the server process itself runs in.
function toDateStr(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

function todayStr() {
  return toDateStr(new Date());
}

// day-of-week (0=Sun..6=Sat) for a YYYY-MM-DD calendar date. Day-of-week for a
// plain calendar date doesn't depend on timezone, so this is parsed as UTC
// midnight deliberately -- do not switch to the +05:30 offset used elsewhere,
// that would shift the instant back into the previous UTC day and return the
// wrong weekday.
function dayOfWeek(dateStr) {
  return new Date(`${dateStr}T00:00:00Z`).getUTCDay();
}

// Builds a Date for HH:mm on the given YYYY-MM-DD, interpreted in IST.
function timeOnDate(dateStr, hhmm) {
  return new Date(`${dateStr}T${hhmm}:00+05:30`);
}

function minutesBetween(earlier, later) {
  return Math.max(0, Math.round((later.getTime() - earlier.getTime()) / 60000));
}

// Inclusive list of YYYY-MM-DD strings between two dates (also YYYY-MM-DD).
function dateRange(fromDateStr, toDateStr_) {
  const dates = [];
  let cur = new Date(`${fromDateStr}T00:00:00+05:30`);
  const end = new Date(`${toDateStr_}T00:00:00+05:30`);
  while (cur.getTime() <= end.getTime()) {
    dates.push(toDateStr(cur));
    cur = new Date(cur.getTime() + 24 * 60 * 60 * 1000);
  }
  return dates;
}

// All YYYY-MM-DD date strings in a given month. month is 1-12.
function monthDateRange(year, month) {
  const first = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate(); // day 0 of next month = last day of this month
  const last = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  return dateRange(first, last);
}

module.exports = {
  TIMEZONE,
  toDateStr,
  todayStr,
  dayOfWeek,
  timeOnDate,
  minutesBetween,
  dateRange,
  monthDateRange,
};
