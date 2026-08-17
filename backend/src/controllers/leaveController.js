const Leave = require("../models/Leave");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const { PERMISSION_MONTHLY_CAP_MINUTES } = require("../services/reportService");
const { monthDateRange, timeOnDate, minutesBetween } = require("../utils/dateUtil");

// Sums this employee's pending+approved permission minutes in the calendar
// month containing `date`, excluding `excludeId` (used on review/edit paths
// if this is ever made editable). Pending requests count too -- otherwise
// someone could get several requests approved in parallel, each individually
// under the cap, that together blow past it.
async function permissionMinutesUsedInMonth(employeeId, date, excludeId) {
  const [year, month] = date.split("-").map(Number);
  const monthDays = monthDateRange(year, month);
  const firstDay = monthDays[0];
  const lastDay = monthDays[monthDays.length - 1];

  const query = {
    employee: employeeId,
    type: "permission",
    status: { $in: ["pending", "approved"] },
    date: { $gte: firstDay, $lte: lastDay },
  };
  if (excludeId) query._id = { $ne: excludeId };

  const existing = await Leave.find(query);
  return existing.reduce((sum, p) => sum + minutesBetween(timeOnDate(p.date, p.fromTime), timeOnDate(p.date, p.toTime)), 0);
}

const applyLeave = asyncHandler(async (req, res) => {
  const { type, leaveCategory, fromDate, toDate, date, fromTime, toTime, reason } = req.body;

  if (!type || !["leave", "permission"].includes(type)) {
    throw new ApiError(400, "type must be 'leave' or 'permission'");
  }
  if (!reason) throw new ApiError(400, "reason is required");

  if (type === "leave") {
    if (!fromDate || !toDate) throw new ApiError(400, "fromDate and toDate are required for a leave request");
    if (toDate < fromDate) throw new ApiError(400, "toDate cannot be before fromDate");
  } else {
    if (!date || !fromTime || !toTime) {
      throw new ApiError(400, "date, fromTime, and toTime are required for a permission request");
    }
    if (toTime <= fromTime) throw new ApiError(400, "toTime must be after fromTime");

    const requestedMinutes = minutesBetween(timeOnDate(date, fromTime), timeOnDate(date, toTime));
    const alreadyUsed = await permissionMinutesUsedInMonth(req.employee._id, date);
    if (alreadyUsed + requestedMinutes > PERMISSION_MONTHLY_CAP_MINUTES) {
      const remaining = Math.max(0, PERMISSION_MONTHLY_CAP_MINUTES - alreadyUsed);
      throw new ApiError(
        400,
        `This request needs ${requestedMinutes} minutes of permission, but only ${remaining} minutes remain this month ` +
          `(cap: ${PERMISSION_MONTHLY_CAP_MINUTES} min/month, already used or pending: ${alreadyUsed} min).`
      );
    }
  }

  const leave = await Leave.create({
    employee: req.employee._id,
    type,
    leaveCategory: leaveCategory || "paid",
    fromDate: type === "leave" ? fromDate : null,
    toDate: type === "leave" ? toDate : null,
    date: type === "permission" ? date : null,
    fromTime: type === "permission" ? fromTime : null,
    toTime: type === "permission" ? toTime : null,
    reason,
  });

  res.status(201).json({ success: true, leave });
});

// Admin sees everyone (optionally filtered); employees see only their own.
const listLeaves = asyncHandler(async (req, res) => {
  const { status, type, employee } = req.query;
  const query = {};

  if (req.employee.role === "admin") {
    if (employee) query.employee = employee;
  } else {
    query.employee = req.employee._id;
  }

  if (status) query.status = status;
  if (type) query.type = type;

  const leaves = await Leave.find(query).populate("employee", "employeeCode name").sort({ createdAt: -1 });
  res.json({ success: true, leaves });
});

const reviewLeave = asyncHandler(async (req, res) => {
  const { decision, reviewNote } = req.body;
  if (!["approved", "rejected"].includes(decision)) {
    throw new ApiError(400, "decision must be 'approved' or 'rejected'");
  }

  const leave = await Leave.findById(req.params.id);
  if (!leave) throw new ApiError(404, "Leave request not found");
  if (leave.status !== "pending") throw new ApiError(400, "This request has already been reviewed");

  leave.status = decision;
  leave.reviewedBy = req.employee._id;
  leave.reviewedAt = new Date();
  leave.reviewNote = reviewNote || "";

  await leave.save();
  res.json({ success: true, leave });
});

module.exports = { applyLeave, listLeaves, reviewLeave };
