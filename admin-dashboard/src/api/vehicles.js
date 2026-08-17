import apiClient from "./client";

export async function listVehicles() {
  const { data } = await apiClient.get("/vehicles");
  return data.vehicles;
}

export async function createVehicle(payload) {
  const { data } = await apiClient.post("/vehicles", payload);
  return data.vehicle;
}

export async function updateVehicle(id, payload) {
  const { data } = await apiClient.patch(`/vehicles/${id}`, payload);
  return data.vehicle;
}

export async function deleteVehicle(id) {
  const { data } = await apiClient.delete(`/vehicles/${id}`);
  return data;
}
