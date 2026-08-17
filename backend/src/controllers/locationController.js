const LocationPing = require("../models/LocationPing");
const Employee = require("../models/Employee");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");

// Single live position update -- the app calls this every ~10 min during
// shift hours (see SHIFT_START/SHIFT_END) while it has a network connection.
// Two things happen: (1) it's appended to LocationPing so the day's route
// can still be reconstructed later, and (2) the employee's lastLocation
// cache is overwritten, which is what the admin's live map reads from.
// Unlike POST /api/location (batch), this is meant to be called in
// near-real-time, one ping per request -- not queued.
const updateLiveLocation = asyncHandler(async (req, res) => {
  const { lat, lng, accuracy, battery, timestamp } = req.body;
  if (lat === undefined || lng === undefined) {
    throw new ApiError(400, "lat and lng are required");
  }

  const recordedAt = timestamp ? new Date(timestamp) : new Date();
  const latNum = Number(lat);
  const lngNum = Number(lng);
  const accuracyNum = accuracy !== undefined ? Number(accuracy) : null;
  const batteryNum = battery !== undefined ? Number(battery) : null;

  await LocationPing.create({
    employee: req.employee._id,
    timestamp: recordedAt,
    lat: latNum,
    lng: lngNum,
    accuracy: accuracyNum,
    battery: batteryNum,
    source: "ping",
  });

  // A stale/delayed retry (e.g. a queued request that finally lands after a
  // newer one already went through) shouldn't be allowed to overwrite the
  // cache with an older position.
  const employee = await Employee.findById(req.employee._id);
  const currentRecordedAt = employee.lastLocation?.recordedAt;
  if (!currentRecordedAt || recordedAt > currentRecordedAt) {
    employee.lastLocation = { lat: latNum, lng: lngNum, accuracy: accuracyNum, battery: batteryNum, recordedAt };
    await employee.save();
  }

  res.status(201).json({ success: true, lastLocation: employee.lastLocation });
});

// Admin-only: the current cached position of every active employee, for a
// "where is everyone right now" map. Employees with no location yet (never
// punched in / never sent a live update) come back with lastLocation.recordedAt null.
const getLiveLocations = asyncHandler(async (req, res) => {
  const employees = await Employee.find({ role: "employee", status: "active" })
    .select("employeeCode name lastLocation assignedVehicle")
    .populate("assignedVehicle", "vehicleNumber")
    .sort({ employeeCode: 1 });

  res.json({
    success: true,
    employees: employees.map((e) => ({
      id: e._id,
      employeeCode: e.employeeCode,
      name: e.name,
      vehicle: e.assignedVehicle ? e.assignedVehicle.vehicleNumber : null,
      lastLocation: e.lastLocation,
    })),
  });
});

// Accepts a batch of pings (the app queues them locally and uploads every
// ~30 min, per the battery-saving design) or a single ping.
const submitPings = asyncHandler(async (req, res) => {
  const pings = Array.isArray(req.body.pings) ? req.body.pings : [req.body];
  if (pings.length === 0) throw new ApiError(400, "No pings provided");

  const docs = pings.map((p) => {
    if (p.lat === undefined || p.lng === undefined || !p.timestamp) {
      throw new ApiError(400, "Each ping requires lat, lng, and timestamp");
    }
    return {
      employee: req.employee._id,
      timestamp: new Date(p.timestamp),
      lat: Number(p.lat),
      lng: Number(p.lng),
      accuracy: p.accuracy !== undefined ? Number(p.accuracy) : null,
      battery: p.battery !== undefined ? Number(p.battery) : null,
      source: "ping",
    };
  });

  await LocationPing.insertMany(docs);

  // A queued batch can arrive after the device reconnects, well after the
  // pings were actually recorded -- still worth refreshing the live-map
  // cache with whichever ping in the batch is newest, same staleness guard
  // as the single-ping endpoint.
  const newest = docs.reduce((latest, p) => (!latest || p.timestamp > latest.timestamp ? p : latest), null);
  if (newest) {
    const employee = await Employee.findById(req.employee._id);
    const currentRecordedAt = employee.lastLocation?.recordedAt;
    if (!currentRecordedAt || newest.timestamp > currentRecordedAt) {
      employee.lastLocation = {
        lat: newest.lat,
        lng: newest.lng,
        accuracy: newest.accuracy,
        battery: newest.battery,
        recordedAt: newest.timestamp,
      };
      await employee.save();
    }
  }

  res.status(201).json({ success: true, inserted: docs.length });
});

// Admin can pass ?employee=<id>; employees can only see their own pings.
const listPings = asyncHandler(async (req, res) => {
  const { from, to } = req.query;
  const employeeId = req.employee.role === "admin" && req.query.employee ? req.query.employee : req.employee._id;

  const query = { employee: employeeId };
  if (from || to) {
    query.timestamp = {};
    if (from) query.timestamp.$gte = new Date(from);
    if (to) query.timestamp.$lte = new Date(to);
  }

  const pings = await LocationPing.find(query).sort({ timestamp: 1 });
  res.json({ success: true, pings });
});

module.exports = { updateLiveLocation, getLiveLocations, submitPings, listPings };
