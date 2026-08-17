import apiClient from "./client";

// Reused (not built for this module) to classify days that have no
// Attendance document at all -- absent, on approved leave, a company
// holiday, or a weekly off. The raw attendance collection only ever
// contains "present"/"half-day" rows (see attendanceService.deriveStatus),
// so "absent" specifically does not exist as a stored status anywhere;
// this report is the one place that business logic (weekly-off days,
// holidays, approved leave) already lives correctly.
export async function getFleetReport(year, month) {
  const { data } = await apiClient.get("/reports/fleet", { params: { year, month } });
  return data.reports;
}

export async function getEmployeeReport(employeeId, year, month) {
  const { data } = await apiClient.get("/reports/employee", { params: { employee: employeeId, year, month } });
  return data.report;
}
