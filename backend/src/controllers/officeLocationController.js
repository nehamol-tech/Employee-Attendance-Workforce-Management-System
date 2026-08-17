const OfficeLocation = require("../models/OfficeLocation");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");

const createOfficeLocation = asyncHandler(async (req, res) => {
  const { name, address, latitude, longitude, radiusMeters } = req.body;
  if (!name || latitude === undefined || longitude === undefined || radiusMeters === undefined) {
    throw new ApiError(400, "name, latitude, longitude, and radiusMeters are required");
  }

  const officeLocation = await OfficeLocation.create({
    name,
    address: address || "",
    latitude: Number(latitude),
    longitude: Number(longitude),
    radiusMeters: Number(radiusMeters),
  });

  res.status(201).json({ success: true, officeLocation });
});

const listOfficeLocations = asyncHandler(async (req, res) => {
  const officeLocations = await OfficeLocation.find().sort({ name: 1 });
  res.json({ success: true, officeLocations });
});

const updateOfficeLocation = asyncHandler(async (req, res) => {
  const { name, address, latitude, longitude, radiusMeters, isActive } = req.body;

  const officeLocation = await OfficeLocation.findById(req.params.id);
  if (!officeLocation) throw new ApiError(404, "Office location not found");

  if (name !== undefined) officeLocation.name = name;
  if (address !== undefined) officeLocation.address = address;
  if (latitude !== undefined) officeLocation.latitude = Number(latitude);
  if (longitude !== undefined) officeLocation.longitude = Number(longitude);
  if (radiusMeters !== undefined) officeLocation.radiusMeters = Number(radiusMeters);
  if (isActive !== undefined) officeLocation.isActive = isActive;

  await officeLocation.save();
  res.json({ success: true, officeLocation });
});

// Safe to hard-delete: attendance records only keep officeLocationId as an
// informational "which office this punch was checked against" reference
// (see Attendance.js), never populated/displayed, so nothing breaks.
const deleteOfficeLocation = asyncHandler(async (req, res) => {
  const officeLocation = await OfficeLocation.findById(req.params.id);
  if (!officeLocation) throw new ApiError(404, "Office location not found");

  await officeLocation.deleteOne();
  res.json({ success: true, message: `${officeLocation.name} deleted.` });
});

module.exports = { createOfficeLocation, listOfficeLocations, updateOfficeLocation, deleteOfficeLocation };
