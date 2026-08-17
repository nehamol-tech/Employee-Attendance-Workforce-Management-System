import apiClient from "./client";

// Admin, server-side filterable by vehicle and/or date range (from/to,
// inclusive on the entry's `date` field) -- the backend already supports
// this directly (see fuelController.listFuelEntries), so no new endpoint
// was needed for Fuel Tracking's filters. Called with no filters, this
// also backs Vehicle Management's "latest odometer reading per vehicle"
// derivation (entries come back newest-first).
export async function listFuelEntries(filters = {}) {
  const { data } = await apiClient.get("/fuel", { params: filters });
  return data.fuelEntries;
}
