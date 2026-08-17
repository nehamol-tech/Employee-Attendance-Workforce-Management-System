import apiClient from "./client";

// One call returns every employee's lunch record for that day (LunchRecord
// has no "give me everyone" concept server-side beyond an unfiltered date
// query, unlike attendance's per-employee history endpoint).
export async function listLunchRecordsByDate(date) {
  const { data } = await apiClient.get("/lunch", { params: { date } });
  return data.lunchRecords;
}

export async function listLunchHistory(employeeId, from, to) {
  const { data } = await apiClient.get("/lunch", { params: { employee: employeeId, from, to } });
  return data.lunchRecords;
}

export async function createLunchRecord(payload) {
  const { data } = await apiClient.post("/lunch", payload);
  return data.lunchRecord;
}

export async function updateLunchRecord(id, payload) {
  const { data } = await apiClient.patch(`/lunch/${id}`, payload);
  return data.lunchRecord;
}
