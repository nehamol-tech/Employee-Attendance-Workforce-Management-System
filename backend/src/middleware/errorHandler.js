const multer = require("multer");
const ApiError = require("../utils/ApiError");

function notFound(req, res, next) {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

const FRIENDLY_FIELD_NAMES = {
  vehicleNumber: "Vehicle number",
  employeeCode: "Employee code",
  date: "Date",
  phone: "Phone number",
  email: "Email",
  billNumber: "Bill number",
};

// MongoDB's raw E11000 message (e.g. "E11000 duplicate key error collection:
// aadrik_tracker.holidays index: date_1 dup key: { date: \"2026-08-15\" }")
// is not something to show an admin. err.keyValue carries the actual
// offending field(s)/value(s), which is enough to build a clean message
// without needing to know every unique index in the app up front.
function friendlyDuplicateKeyMessage(err) {
  const keyValue = err.keyValue || {};
  const fields = Object.keys(keyValue);
  if (fields.length === 0) return "This record already exists.";

  // Attendance's and LunchRecord's unique indexes are both {employee, date}
  // together -- a compound conflict there means "already punched in" /
  // "already has a lunch entry" for this date, not a generic single-field
  // duplicate. err.message carries the collection name, which is enough to
  // tell the two apart without a dedicated flag.
  if (fields.includes("employee") && fields.includes("date")) {
    if (/lunchrecords/i.test(err.message || "")) {
      return "A lunch record already exists for this employee on this date.";
    }
    return "An attendance record already exists for this employee on this date.";
  }

  const field = fields[0];
  const label = FRIENDLY_FIELD_NAMES[field] || field;
  return `${label} '${keyValue[field]}' is already in use.`;
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const isDuplicateKey = err.code === 11000;
  // Multer errors (file too large, unexpected field, etc.) are client
  // mistakes, not server failures -- without this they'd fall through to
  // the generic 500 branch and get logged/reported as an internal error.
  const isMulterError = err instanceof multer.MulterError;
  // A malformed or missing :id/:employeeId param (bad/stale URL, undefined
  // slipped into a request) makes Mongoose throw CastError when it tries to
  // interpret the string as an ObjectId -- a client mistake, not a server
  // failure, and its raw message otherwise leaks Mongoose/model internals.
  const isCastError = err.name === "CastError";

  let statusCode;
  let message;
  if (err instanceof ApiError) {
    statusCode = err.statusCode;
    message = err.message;
  } else if (isDuplicateKey) {
    statusCode = 409;
    message = friendlyDuplicateKeyMessage(err);
  } else if (isMulterError) {
    statusCode = 400;
    message = err.message;
  } else if (isCastError) {
    statusCode = 400;
    message = "Invalid ID.";
  } else {
    statusCode = err.statusCode || 500;
    message = err.message || "Internal server error";
  }

  if (statusCode >= 500) {
    console.error(err);
  }

  res.status(statusCode).json({
    success: false,
    message,
  });
}

module.exports = { notFound, errorHandler };
