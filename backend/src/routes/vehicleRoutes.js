const express = require("express");
const { createVehicle, listVehicles, updateVehicle, deleteVehicle } = require("../controllers/vehicleController");
const { requireAuth, requireAdmin } = require("../middleware/auth");

const router = express.Router();

router.use(requireAuth, requireAdmin);

router.post("/", createVehicle);
router.get("/", listVehicles);
router.patch("/:id", updateVehicle);
router.delete("/:id", deleteVehicle);

module.exports = router;
