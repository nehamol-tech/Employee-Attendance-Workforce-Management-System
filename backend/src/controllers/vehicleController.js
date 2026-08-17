const Vehicle = require("../models/Vehicle");
const FuelEntry = require("../models/FuelEntry");
const Employee = require("../models/Employee");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");

const createVehicle = asyncHandler(async (req, res) => {
  const { vehicleNumber, model, type, assignedTo, tankCapacityLitres } = req.body;
  if (!vehicleNumber) throw new ApiError(400, "vehicleNumber is required");

  const vehicle = await Vehicle.create({
    vehicleNumber: vehicleNumber.trim().toUpperCase(),
    model: model || null,
    type,
    assignedTo: assignedTo || null,
    tankCapacityLitres: tankCapacityLitres || null,
  });

  res.status(201).json({ success: true, vehicle });
});

const listVehicles = asyncHandler(async (req, res) => {
  const vehicles = await Vehicle.find().populate("assignedTo", "employeeCode name").sort({ vehicleNumber: 1 });
  res.json({ success: true, vehicles });
});

const updateVehicle = asyncHandler(async (req, res) => {
  const { model, type, assignedTo, tankCapacityLitres, status } = req.body;

  const vehicle = await Vehicle.findById(req.params.id);
  if (!vehicle) throw new ApiError(404, "Vehicle not found");

  if (model !== undefined) vehicle.model = model || null;
  if (type !== undefined) vehicle.type = type;
  if (assignedTo !== undefined) vehicle.assignedTo = assignedTo || null;
  if (tankCapacityLitres !== undefined) vehicle.tankCapacityLitres = tankCapacityLitres;
  if (status !== undefined) vehicle.status = status;

  await vehicle.save();
  res.json({ success: true, vehicle });
});

// Unlike office locations, fuel entries keep a REQUIRED reference to their
// vehicle (financial/reconciliation history) -- deleting one out from under
// them would either violate that or leave broken records. So this refuses
// to delete a vehicle that's ever had a fuel fill logged; use the
// active/inactive status toggle instead for a retired vehicle with history.
const deleteVehicle = asyncHandler(async (req, res) => {
  const vehicle = await Vehicle.findById(req.params.id);
  if (!vehicle) throw new ApiError(404, "Vehicle not found");

  const fuelHistoryCount = await FuelEntry.countDocuments({ vehicle: vehicle._id });
  if (fuelHistoryCount > 0) {
    throw new ApiError(
      400,
      `Can't delete ${vehicle.vehicleNumber} -- it has ${fuelHistoryCount} fuel entr${fuelHistoryCount === 1 ? "y" : "ies"} on record. Set it to Inactive instead to keep that history.`
    );
  }

  await Employee.updateMany({ assignedVehicle: vehicle._id }, { $set: { assignedVehicle: null } });
  await vehicle.deleteOne();
  res.json({ success: true, message: `${vehicle.vehicleNumber} deleted.` });
});

module.exports = { createVehicle, listVehicles, updateVehicle, deleteVehicle };
