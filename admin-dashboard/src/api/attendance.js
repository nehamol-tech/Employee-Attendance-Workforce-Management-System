import apiClient from "./client";

// Admin-only in practice (the dashboard always passes `employee`): the
// backend's /attendance/history has no "give me everyone" mode -- it either
// returns the caller's own records, or (for an admin) one specific
// employee's, so listing a whole day across the roster means calling this
// once per employee and merging client-side. See listDayForEmployees below.
export async function getAttendanceHistory(employeeId, from, to) {
  const { data } = await apiClient.get("/attendance/history", { params: { employee: employeeId, from, to } });
  return data.records;
}

// One attendance record per employee per exact date (Attendance has a unique
// employee+date index), so this returns a Map<employeeId, record|null>.
export async function listDayForEmployees(employeeIds, date) {
  const results = await Promise.all(
    employeeIds.map(async (id) => {
      const records = await getAttendanceHistory(id, date, date);
      return [id, records[0] || null];
    })
  );
  return new Map(results);
}

// Same fan-out, generalized to a date range for the Attendance Report --
// each employee can have multiple records across a range, so this returns a
// flat array of { employee, record } rather than one-per-employee.
export async function listRangeForEmployees(employees, from, to) {
  const results = await Promise.all(
    employees.map(async (employee) => {
      const records = await getAttendanceHistory(employee._id, from, to);
      return records.map((record) => ({ employee, record }));
    })
  );
  return results.flat();
}
