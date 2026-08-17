import apiClient from "./client";

// Admin-only: cached current position of every active employee.
export async function getLiveLocations() {
  const { data } = await apiClient.get("/location/live");
  return data.employees;
}

// Raw ping history for one employee over a date/time range -- this is the
// entire GPS-history mechanism the backend has (LocationPing docs written
// by the mobile app's periodic background pings). There is no separate
// "route" or "trip" endpoint; a route is just these points connected in
// order, computed client-side.
export async function getLocationHistory(employeeId, from, to) {
  const { data } = await apiClient.get("/location", { params: { employee: employeeId, from, to } });
  return data.pings;
}
