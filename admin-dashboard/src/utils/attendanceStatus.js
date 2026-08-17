// Shared between AttendancePage (table + filter) and AttendanceDetailModal
// (detail view) so the label/bucket vocabulary can't drift between the two.
export const BUCKET_LABELS = {
  present: "Present",
  "half-day": "Half-day",
  absent: "Absent",
  "paid-leave": "Paid Leave",
  "unpaid-leave": "Unpaid Leave",
  holiday: "Company Holiday",
  "week-off": "Weekly Off",
  future: "Upcoming",
};

export function bucketBadgeClass(bucket) {
  if (bucket === "present") return "badge-live";
  if (bucket === "half-day") return "badge-stale";
  if (bucket === "absent") return "badge-danger";
  return "badge-none"; // paid-leave, unpaid-leave, holiday, week-off, future
}
