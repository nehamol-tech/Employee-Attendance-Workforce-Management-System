// Shared between Leave Approval and the Leave Report -- pure formatting/
// aggregation over fields already on a Leave record, no API involved.

export function typeLabel(leave) {
  if (leave.type === "permission") return "Permission";
  const cat = leave.leaveCategory ? leave.leaveCategory[0].toUpperCase() + leave.leaveCategory.slice(1) : "";
  return `${cat} Leave`.trim();
}

// Whole days for a "leave" request; null for "permission" (measured in
// minutes, not days -- see durationMinutes).
export function durationDays(leave) {
  if (leave.type !== "leave" || !leave.fromDate || !leave.toDate) return null;
  const from = new Date(`${leave.fromDate}T00:00:00`);
  const to = new Date(`${leave.toDate}T00:00:00`);
  return Math.round((to - from) / 86400000) + 1;
}

// Minutes for a "permission" request; null for "leave".
export function durationMinutes(leave) {
  if (leave.type !== "permission" || !leave.fromTime || !leave.toTime) return null;
  const [fh, fm] = leave.fromTime.split(":").map(Number);
  const [th, tm] = leave.toTime.split(":").map(Number);
  return th * 60 + tm - (fh * 60 + fm);
}

export function durationLabel(leave) {
  const days = durationDays(leave);
  if (days !== null) return `${days} day${days === 1 ? "" : "s"}`;
  const minutes = durationMinutes(leave);
  if (minutes === null) return "--";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

// The single date a leave/permission request is "about", for date-range
// filtering -- a multi-day leave is anchored to its start date.
export function referenceDate(leave) {
  return leave.type === "leave" ? leave.fromDate : leave.date;
}

export function statusBadgeClass(status) {
  if (status === "approved") return "badge-live";
  if (status === "rejected") return "badge-danger";
  return "badge-stale"; // pending
}
