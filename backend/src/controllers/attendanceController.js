const Attendance = require("../models/Attendance");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const { publicUrl } = require("../middleware/upload");
const { todayStr } = require("../utils/dateUtil");
const { checkGeofence } = require("../services/geofenceService");
const { verifyFaceToken } = require("../utils/faceToken");
const {
  computeLateMinutes,
  computeGrossMinutes,
  computeNetWorkingMinutes,
  deriveStatus,
  requiredShiftMinutes,
} = require("../services/attendanceService");

function parseNum(value, label) {
  const n = Number(value);
  if (Number.isNaN(n)) throw new ApiError(400, `${label} must be a number`);
  return n;
}

const punchIn = asyncHandler(async (req, res) => {
  const { lat, lng, accuracy, odometerReading, odometerSource, ocrReading, faceToken } = req.body;
  const selfieFile = req.files?.selfie?.[0];
  const odometerFile = req.files?.odometerPhoto?.[0];

  if (lat === undefined || lat === "" || lng === undefined || lng === "") {
    throw new ApiError(400, "lat and lng are required");
  }

  // Face-registered employees prove presence via a verified face token (see
  // faceController.verifyFace) instead of a plain manual selfie upload --
  // everyone else keeps the original selfie requirement completely
  // unchanged, so rolling this out never blocks anyone who hasn't
  // personally registered their face yet.
  let photoUrl;
  let faceVerified = false;
  let faceSimilarity = null;
  if (req.employee.faceRegistered) {
    const decoded = verifyFaceToken(faceToken, req.employee);
    photoUrl = decoded.photoUrl;
    faceVerified = true;
    faceSimilarity = decoded.similarity;
  } else {
    if (!selfieFile) throw new ApiError(400, "selfie photo is required");
    photoUrl = publicUrl("selfies", selfieFile.filename);
  }
  // Odometer reading is optional -- most employees don't use a company
  // vehicle. Only when one is actually submitted does its accompanying
  // photo (if odometerSource is "photo") become required.
  const odometerProvided = odometerReading !== undefined && odometerReading !== "";
  if (odometerProvided && odometerSource === "photo" && !odometerFile) {
    throw new ApiError(400, "odometerPhoto is required when odometerSource is 'photo'");
  }

  const date = todayStr();
  const employeeId = req.employee._id;

  const existing = await Attendance.findOne({ employee: employeeId, date });
  if (existing?.punchIn) {
    throw new ApiError(400, "Already punched in today");
  }

  const parsedLat = parseNum(lat, "lat");
  const parsedLng = parseNum(lng, "lng");

  // Reject outright (nothing saved) when a real geofence check fails.
  // withinGeofence === null means no active OfficeLocation exists to check
  // against yet, so it is not treated as a failure -- see geofenceService.js.
  const geofence = await checkGeofence(parsedLat, parsedLng);
  if (geofence.withinGeofence === false) {
    throw new ApiError(
      403,
      `You are ${geofence.distanceFromOfficeMeters}m from the nearest office, which is outside the allowed range. Attendance not recorded.`
    );
  }

  const punchInTime = new Date();
  const odoReading = odometerProvided ? parseNum(odometerReading, "odometerReading") : null;

  const punchInData = {
    time: punchInTime,
    lat: parsedLat,
    lng: parsedLng,
    accuracy: accuracy !== undefined ? parseNum(accuracy, "accuracy") : null,
    photoUrl,
    odometerReading: odoReading,
    odometerPhotoUrl: odometerFile ? publicUrl("odometer", odometerFile.filename) : null,
    odometerSource: odometerSource === "manual" ? "manual" : "photo",
    ocrReading: ocrReading !== undefined && ocrReading !== "" ? parseNum(ocrReading, "ocrReading") : null,
    withinGeofence: geofence.withinGeofence,
    distanceFromOfficeMeters: geofence.distanceFromOfficeMeters,
    officeLocationId: geofence.officeLocationId,
    faceVerified,
    faceSimilarity,
  };

  const lateMinutes = computeLateMinutes(date, punchInTime);

  const attendance = existing
    ? Object.assign(existing, { punchIn: punchInData, status: "present", lateMinutes })
    : new Attendance({
        employee: employeeId,
        date,
        punchIn: punchInData,
        status: "present",
        lateMinutes,
      });

  try {
    await attendance.save();
  } catch (err) {
    // A concurrent request (a retry after a dropped response, a double-tap
    // that slipped past the client's own submit-button guard, etc.) can win
    // the race between the findOne check above and this save. Treat it as
    // success -- the employee is punched in either way -- instead of
    // surfacing a raw duplicate-key error for something that isn't really
    // a mistake.
    if (err.code === 11000) {
      const current = await Attendance.findOne({ employee: employeeId, date });
      if (current?.punchIn) {
        return res.status(200).json({ success: true, attendance: current });
      }
    }
    throw err;
  }

  res.status(201).json({ success: true, attendance });
});

const punchOut = asyncHandler(async (req, res) => {
  const { lat, lng, accuracy, odometerReading, odometerSource, ocrReading, faceToken } = req.body;
  const selfieFile = req.files?.selfie?.[0];
  const odometerFile = req.files?.odometerPhoto?.[0];

  if (lat === undefined || lat === "" || lng === undefined || lng === "") {
    throw new ApiError(400, "lat and lng are required");
  }

  // Same face-token gate as punchIn -- see the comment there.
  let photoUrl;
  let faceVerified = false;
  let faceSimilarity = null;
  if (req.employee.faceRegistered) {
    const decoded = verifyFaceToken(faceToken, req.employee);
    photoUrl = decoded.photoUrl;
    faceVerified = true;
    faceSimilarity = decoded.similarity;
  } else {
    if (!selfieFile) throw new ApiError(400, "selfie photo is required");
    photoUrl = publicUrl("selfies", selfieFile.filename);
  }
  // Odometer reading is optional -- most employees don't use a company
  // vehicle. Only when one is actually submitted does its accompanying
  // photo (if odometerSource is "photo") become required.
  const odometerProvided = odometerReading !== undefined && odometerReading !== "";
  if (odometerProvided && odometerSource === "photo" && !odometerFile) {
    throw new ApiError(400, "odometerPhoto is required when odometerSource is 'photo'");
  }

  const date = todayStr();
  const employeeId = req.employee._id;

  const attendance = await Attendance.findOne({ employee: employeeId, date });
  if (!attendance?.punchIn) {
    throw new ApiError(400, "Must punch in before punching out");
  }
  if (attendance.punchOut) {
    throw new ApiError(400, "Already punched out today");
  }

  const odoReading = odometerProvided ? parseNum(odometerReading, "odometerReading") : null;
  if (odoReading !== null && attendance.punchIn.odometerReading !== null && odoReading < attendance.punchIn.odometerReading) {
    throw new ApiError(
      400,
      `Odometer reading (${odoReading}) cannot be less than punch-in reading (${attendance.punchIn.odometerReading})`
    );
  }

  const parsedLat = parseNum(lat, "lat");
  const parsedLng = parseNum(lng, "lng");

  const geofence = await checkGeofence(parsedLat, parsedLng);
  if (geofence.withinGeofence === false) {
    throw new ApiError(
      403,
      `You are ${geofence.distanceFromOfficeMeters}m from the nearest office, which is outside the allowed range. Attendance not recorded.`
    );
  }

  const punchOutTime = new Date();

  const punchOutData = {
    time: punchOutTime,
    lat: parsedLat,
    lng: parsedLng,
    accuracy: accuracy !== undefined ? parseNum(accuracy, "accuracy") : null,
    photoUrl,
    odometerReading: odoReading,
    odometerPhotoUrl: odometerFile ? publicUrl("odometer", odometerFile.filename) : null,
    odometerSource: odometerSource === "manual" ? "manual" : "photo",
    ocrReading: ocrReading !== undefined && ocrReading !== "" ? parseNum(ocrReading, "ocrReading") : null,
    withinGeofence: geofence.withinGeofence,
    distanceFromOfficeMeters: geofence.distanceFromOfficeMeters,
    officeLocationId: geofence.officeLocationId,
    faceVerified,
    faceSimilarity,
  };

  const grossMinutes = computeGrossMinutes(attendance.punchIn.time, punchOutTime);
  const workingMinutes = computeNetWorkingMinutes(grossMinutes);
  const status = deriveStatus(workingMinutes, requiredShiftMinutes(date));

  // Atomic and conditioned on punchOut still being unset -- closes the race
  // between the check above and this write (a retry, a double-tap that
  // slipped past the client's own submit-button guard, etc.). Updating an
  // existing document doesn't trigger a duplicate-key error the way
  // punch-in's insert does, so this needs its own guard rather than a
  // try/catch on err.code === 11000.
  const updated = await Attendance.findOneAndUpdate(
    { _id: attendance._id, punchOut: null },
    { $set: { punchOut: punchOutData, grossMinutes, workingMinutes, status } },
    { new: true }
  );

  if (!updated) {
    // Lost the race -- a concurrent request already recorded the punch-out.
    // Treat it as a successful retry rather than erroring.
    const current = await Attendance.findById(attendance._id);
    return res.status(200).json({ success: true, attendance: current });
  }

  res.json({ success: true, attendance: updated });
});

const today = asyncHandler(async (req, res) => {
  const date = todayStr();
  const attendance = await Attendance.findOne({ employee: req.employee._id, date });
  res.json({ success: true, date, attendance: attendance || null });
});

// Admin can pass ?employee=<id>; employees can only see their own history.
const history = asyncHandler(async (req, res) => {
  const { from, to } = req.query;
  const employeeId = req.employee.role === "admin" && req.query.employee ? req.query.employee : req.employee._id;

  const query = { employee: employeeId };
  if (from || to) {
    query.date = {};
    if (from) query.date.$gte = from;
    if (to) query.date.$lte = to;
  }

  const records = await Attendance.find(query).sort({ date: 1 });
  res.json({ success: true, records });
});

module.exports = { punchIn, punchOut, today, history };
