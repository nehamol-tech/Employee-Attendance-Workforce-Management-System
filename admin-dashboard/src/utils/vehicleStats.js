// Shared between Vehicle Management and the Vehicle/Fuel Report sections --
// all client-side derivations over data the backend already returns, not
// backed by dedicated endpoints (there is no "latest odometer" or
// "fuel consumption by vehicle over an arbitrary range" API).

// First match wins because callers pass entries sorted newest-first
// (the /fuel endpoint's default sort), so this is each vehicle's latest fill.
export function latestOdometerByVehicle(fuelEntries) {
  const map = new Map();
  for (const entry of fuelEntries) {
    const vehicleId = entry.vehicle?._id;
    if (!vehicleId || map.has(vehicleId)) continue;
    map.set(vehicleId, { reading: entry.odometerReading, at: entry.filledAt });
  }
  return map;
}

// Only an *active* employee counts as a real assignment -- see
// EmployeeFormModal for where the one-vehicle-per-active-employee guard
// lives; Vehicle.assignedTo is unused dead data (nothing else reads it).
export function assignedEmployeesFor(vehicleId, employees) {
  return employees.filter((e) => {
    if (e.status !== "active") return false;
    const av = e.assignedVehicle;
    const avId = av && typeof av === "object" ? av._id : av;
    return avId === vehicleId;
  });
}

// Reimplements the same math as reportController.getFuelSummary
// (fills/totalLitres/totalAmount/totalDistanceKm/avgKmpl per vehicle), but
// over any client-filtered set of entries rather than a fixed calendar
// month -- so it works with the Fuel Report's arbitrary date-range filter,
// which the backend's month-locked endpoint can't.
export function groupFuelStatsByVehicle(entries) {
  const byVehicle = new Map();
  for (const e of entries) {
    const vehicleId = e.vehicle?._id;
    if (!vehicleId) continue;
    if (!byVehicle.has(vehicleId)) {
      byVehicle.set(vehicleId, { vehicle: e.vehicle, fills: 0, totalLitres: 0, totalAmount: 0, exceptionCount: 0, entries: [] });
    }
    const bucket = byVehicle.get(vehicleId);
    bucket.fills += 1;
    bucket.totalLitres += e.litres;
    bucket.totalAmount += e.amount;
    bucket.exceptionCount += e.exceptions?.length || 0;
    bucket.entries.push(e);
  }

  const stats = new Map();
  for (const [vehicleId, bucket] of byVehicle) {
    const sorted = [...bucket.entries].sort((a, b) => new Date(a.filledAt) - new Date(b.filledAt));
    let totalDistanceKm = 0;
    for (let i = 1; i < sorted.length; i++) {
      totalDistanceKm += Math.max(0, sorted[i].odometerReading - sorted[i - 1].odometerReading);
    }
    stats.set(vehicleId, {
      vehicle: bucket.vehicle,
      fills: bucket.fills,
      totalLitres: Number(bucket.totalLitres.toFixed(2)),
      totalAmount: Number(bucket.totalAmount.toFixed(2)),
      totalDistanceKm: Number(totalDistanceKm.toFixed(1)),
      avgKmpl: totalDistanceKm > 0 && bucket.totalLitres > 0 ? Number((totalDistanceKm / bucket.totalLitres).toFixed(2)) : null,
      exceptionCount: bucket.exceptionCount,
    });
  }
  return stats;
}
