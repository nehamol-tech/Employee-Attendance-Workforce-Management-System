const Holiday = require("../models/Holiday");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");

const createHoliday = asyncHandler(async (req, res) => {
  const { date, name } = req.body;
  if (!date || !name) throw new ApiError(400, "date and name are required");

  const holiday = await Holiday.create({ date, name });
  res.status(201).json({ success: true, holiday });
});

const listHolidays = asyncHandler(async (req, res) => {
  const { from, to } = req.query;
  const query = {};
  if (from || to) {
    query.date = {};
    if (from) query.date.$gte = from;
    if (to) query.date.$lte = to;
  }
  const holidays = await Holiday.find(query).sort({ date: 1 });
  res.json({ success: true, holidays });
});

const deleteHoliday = asyncHandler(async (req, res) => {
  const holiday = await Holiday.findByIdAndDelete(req.params.id);
  if (!holiday) throw new ApiError(404, "Holiday not found");
  res.json({ success: true, message: "Holiday deleted" });
});

module.exports = { createHoliday, listHolidays, deleteHoliday };
