import apiClient from "./client";

export async function listPayslips(params = {}) {
  const { data } = await apiClient.get("/payslips", { params });
  return data; // { payslips, total, page, limit, totalPages }
}

export async function getPayslip(id) {
  const { data } = await apiClient.get(`/payslips/${id}`);
  return data.payslip;
}

export async function getPayslipsForEmployee(employeeId) {
  const { data } = await apiClient.get(`/payslips/employee/${employeeId}`);
  return data.payslips;
}

export async function createPayslip(payload) {
  const { data } = await apiClient.post("/payslips", payload);
  return data.payslip;
}

export async function updatePayslip(id, payload) {
  const { data } = await apiClient.put(`/payslips/${id}`, payload);
  return data.payslip;
}

export async function deletePayslip(id) {
  const { data } = await apiClient.delete(`/payslips/${id}`);
  return data;
}

// Streams the PDF as a blob and triggers a normal browser download -- axios
// won't follow a plain <a href> to an authenticated endpoint (no way to
// attach the bearer token to a direct navigation), so the file has to be
// fetched here and turned into a download manually.
export async function downloadPayslipPdf(id, filename) {
  const response = await apiClient.get(`/payslips/download/${id}`, { responseType: "blob" });
  const url = URL.createObjectURL(response.data);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename || `payslip-${id}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
