import apiClient from "./client";

export async function listEmployees() {
  const { data } = await apiClient.get("/employees");
  return data.employees;
}

// Employee create/update now accept multipart/form-data (an optional photo
// upload) instead of JSON. weeklyOffDays and emergencyContact are sent
// JSON-stringified since multipart fields can't carry an array/object
// directly -- the backend (employeeController.js) parses both tolerantly.
function toFormData(payload) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined) continue;
    if (key === "photo") {
      if (value) formData.append("photo", value);
    } else if (key === "weeklyOffDays") {
      formData.append("weeklyOffDays", JSON.stringify(value || []));
    } else if (key === "emergencyContact") {
      formData.append("emergencyContact", JSON.stringify(value || {}));
    } else {
      formData.append(key, value === null ? "" : value);
    }
  }
  return formData;
}

export async function createEmployee(payload) {
  const { data } = await apiClient.post("/employees", toFormData(payload));
  return data; // { employee, firstLoginCredentials }
}

export async function updateEmployee(id, payload) {
  const { data } = await apiClient.patch(`/employees/${id}`, toFormData(payload));
  return data.employee;
}

export async function resetDevice(id) {
  const { data } = await apiClient.post(`/employees/${id}/reset-device`);
  return data;
}

export async function resetPin(id) {
  const { data } = await apiClient.post(`/employees/${id}/reset-pin`);
  return data; // { newPin }
}

export async function deleteEmployee(id) {
  const { data } = await apiClient.delete(`/employees/${id}`);
  return data;
}
