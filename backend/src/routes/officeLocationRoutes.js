const express = require("express");
const {
  createOfficeLocation,
  listOfficeLocations,
  updateOfficeLocation,
  deleteOfficeLocation,
} = require("../controllers/officeLocationController");
const { requireAuth, requireAdmin } = require("../middleware/auth");

const router = express.Router();

router.use(requireAuth, requireAdmin);

router.post("/", createOfficeLocation);
router.get("/", listOfficeLocations);
router.patch("/:id", updateOfficeLocation);
router.delete("/:id", deleteOfficeLocation);

module.exports = router;
