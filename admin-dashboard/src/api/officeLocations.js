import apiClient from "./client";

export async function listOfficeLocations() {
  const { data } = await apiClient.get("/office-locations");
  return data.officeLocations;
}

export async function createOfficeLocation(payload) {
  const { data } = await apiClient.post("/office-locations", payload);
  return data.officeLocation;
}

export async function updateOfficeLocation(id, payload) {
  const { data } = await apiClient.patch(`/office-locations/${id}`, payload);
  return data.officeLocation;
}

export async function deleteOfficeLocation(id) {
  const { data } = await apiClient.delete(`/office-locations/${id}`);
  return data;
}
