// FuelEntry has no explicit "status" field -- the closest equivalent the
// backend supports is the `exceptions` array computed by
// fuelReconciliationService (OCR mismatch, odometer rollback, tank capacity
// exceeded, etc). No exceptions -> Clean; any exception -> Flagged, colored
// by the worst severity present. Mirrors the mobile app's fuel history tile
// (check vs warning icon) so the two surfaces agree on what "flagged" means.
export function fuelStatusLabel(exceptions) {
  return exceptions && exceptions.length > 0 ? "Flagged" : "Clean";
}

export function fuelStatusBadgeClass(exceptions) {
  if (!exceptions || exceptions.length === 0) return "badge-live";
  return exceptions.some((e) => e.severity === "high") ? "badge-danger" : "badge-stale";
}

export function severityBadgeClass(severity) {
  if (severity === "high") return "badge-danger";
  if (severity === "medium") return "badge-stale";
  return "badge-none"; // low
}
