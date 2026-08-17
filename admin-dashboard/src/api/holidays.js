import apiClient from "./client";

export async function listHolidays(filters = {}) {
  const { data } = await apiClient.get("/holidays", { params: filters });
  return data.holidays;
}

export async function createHoliday(payload) {
  const { data } = await apiClient.post("/holidays", payload);
  return data.holiday;
}

export async function deleteHoliday(id) {
  const { data } = await apiClient.delete(`/holidays/${id}`);
  return data;
}
