const express = require("express");
const {
  createEmployee,
  listEmployees,
  getEmployee,
  updateEmployee,
  resetDevice,
  resetPin,
  deleteEmployee,
} = require("../controllers/employeeController");
const { requireAuth, requireAdmin } = require("../middleware/auth");
const { uploaderFor, verifyImageSignature } = require("../middleware/upload");

const router = express.Router();

router.use(requireAuth, requireAdmin);

// Photo is optional -- admin creates/edits employees with or without one,
// same as email/assignedVehicle already being optional on this model.
const photoUpload = uploaderFor("profiles").single("photo");

router.post("/", photoUpload, verifyImageSignature, createEmployee);
router.get("/", listEmployees);
router.get("/:id", getEmployee);
router.patch("/:id", photoUpload, verifyImageSignature, updateEmployee);
router.post("/:id/reset-device", resetDevice);
router.post("/:id/reset-pin", resetPin);
router.delete("/:id", deleteEmployee);

module.exports = router;
