const LunchRecord = require("../models/LunchRecord");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const { toLunchTime, isValidOrder, computeDuration } = require("../services/lunchService");

// Resolves "HH:mm" strings (or undefined/null/"" for "not entered") against
// the record's date into Date objects, and enforces the one ordering rule
// that applies regardless of create vs. update.
function resolveTimes(dateStr, lunchOutTime, lunchInTime) {
  const lunchOut = lunchOutTime ? toLunchTime(dateStr, lunchOutTime) : null;
  const lunchIn = lunchInTime ? toLunchTime(dateStr, lunchInTime) : null;
  if (!isValidOrder(lunchOut, lunchIn)) {
    throw new ApiError(400, "Lunch In cannot be earlier than Lunch Out");
  }
  return { lunchOut, lunchIn };
}

const createLunchRecord = asyncHandler(async (req, res) => {
  const { employee, date, lunchOutTime, lunchInTime, notes } = req.body;
  if (!employee || !date) throw new ApiError(400, "employee and date are required");
  // Lunch Out can be saved on its own (employee still at lunch), but at
  // least one time has to be entered -- an entirely empty record isn't useful.
  if (!lunchOutTime && !lunchInTime) throw new ApiError(400, "lunchOutTime or lunchInTime is required");

  const { lunchOut, lunchIn } = resolveTimes(date, lunchOutTime, lunchInTime);

  const lunchRecord = await LunchRecord.create({
    employee,
    date,
    lunchOut,
    lunchIn,
    durationMinutes: computeDuration(lunchOut, lunchIn),
    notes: notes || "",
    createdBy: req.employee._id,
  });

  res.status(201).json({ success: true, lunchRecord });
});

// ?date=YYYY-MM-DD for a single day across every employee (Lunch Time page),
// or ?employee=<id>&from=&to= for one employee's history.
const listLunchRecords = asyncHandler(async (req, res) => {
  const { date, employee, from, to } = req.query;
  const query = {};
  if (employee) query.employee = employee;
  if (date) {
    query.date = date;
  } else if (from || to) {
    query.date = {};
    if (from) query.date.$gte = from;
    if (to) query.date.$lte = to;
  }

  const lunchRecords = await LunchRecord.find(query).sort({ date: 1 });
  res.json({ success: true, lunchRecords });
});

// Partial update -- a field is only changed when its key is present in the
// body at all, so the admin can correct just Lunch Out (or just Lunch In)
// without needing to resend the other. Duration is always recalculated.
const updateLunchRecord = asyncHandler(async (req, res) => {
  const lunchRecord = await LunchRecord.findById(req.params.id);
  if (!lunchRecord) throw new ApiError(404, "Lunch record not found");

  const nextLunchOut =
    req.body.lunchOutTime !== undefined ? toLunchTime(lunchRecord.date, req.body.lunchOutTime) : lunchRecord.lunchOut;
  const nextLunchIn =
    req.body.lunchInTime !== undefined ? toLunchTime(lunchRecord.date, req.body.lunchInTime) : lunchRecord.lunchIn;

  if (!isValidOrder(nextLunchOut, nextLunchIn)) {
    throw new ApiError(400, "Lunch In cannot be earlier than Lunch Out");
  }

  lunchRecord.lunchOut = nextLunchOut;
  lunchRecord.lunchIn = nextLunchIn;
  lunchRecord.durationMinutes = computeDuration(nextLunchOut, nextLunchIn);
  if (req.body.notes !== undefined) lunchRecord.notes = req.body.notes;
  lunchRecord.updatedBy = req.employee._id;

  await lunchRecord.save();
  res.json({ success: true, lunchRecord });
});

module.exports = { createLunchRecord, listLunchRecords, updateLunchRecord };
