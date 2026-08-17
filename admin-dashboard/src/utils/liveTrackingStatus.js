// Marker/list status is a client-side derivation over two independently
// real, backend-sourced signals -- there is no single "tracking status"
// field anywhere in the API:
//   1. lastLocation.recordedAt (from /location/live) -- how fresh the most
//      recent GPS ping is.
//   2. today's Attendance record (punchIn/punchOut presence) -- whether the
//      employee is actually on shift right now.
// Five mutually exclusive states, evaluated in this priority order:
//   - No Location: never sent a ping, ever.
//   - Checked Out: punched out today -- authoritative regardless of ping
//     age, since the mobile app deliberately stops sending pings after
//     punch-out (LocationTrackingService.stop()).
//   - Working: punched in, not out, and the last ping is within
//     FRESH_MINUTES -- actively on shift and actively reporting.
//   - Checked In: punched in, not out, but the last ping is older than
//     FRESH_MINUTES -- on shift, signal/reporting has lagged.
//   - Offline: none of the above -- not on shift today at all, just an
//     old cached position from some previous session.
export const FRESH_MINUTES = 15; // ~1.5x the app's ~10-min ping interval

export const STATUS_META = {
  "no-location": { label: "No Location", color: "#9ca3af", badgeClass: "badge-none" },
  "checked-out": { label: "Checked Out", color: "#3b82f6", badgeClass: "badge-info" },
  working: { label: "Working", color: "#2e7d32", badgeClass: "badge-live" },
  "checked-in": { label: "Checked In", color: "#b45309", badgeClass: "badge-stale" },
  offline: { label: "Offline", color: "#9ca3af", badgeClass: "badge-none" },
};

export function minutesAgo(dateStr) {
  if (!dateStr) return null;
  return (Date.now() - new Date(dateStr).getTime()) / 60000;
}

export function trackingStatus(lastLocation, attendanceRecord) {
  if (!lastLocation?.recordedAt) return "no-location";
  if (attendanceRecord?.punchOut) return "checked-out";
  if (attendanceRecord?.punchIn && !attendanceRecord.punchOut) {
    const mins = minutesAgo(lastLocation.recordedAt);
    return mins !== null && mins <= FRESH_MINUTES ? "working" : "checked-in";
  }
  return "offline";
}

export function relativeTime(dateStr) {
  const mins = minutesAgo(dateStr);
  if (mins === null) return "Never reported";
  if (mins < 1) return "Just now";
  if (mins < 60) return `${Math.round(mins)} min ago`;
  const hours = mins / 60;
  if (hours < 24) return `${Math.round(hours)} hr ago`;
  return `${Math.round(hours / 24)} d ago`;
}
