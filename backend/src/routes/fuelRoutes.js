const express = require("express");
const { createFuelEntry, listFuelEntries } = require("../controllers/fuelController");
const { requireAuth } = require("../middleware/auth");
const { multiUploader, verifyImageSignature } = require("../middleware/upload");

const router = express.Router();

const fuelUpload = multiUploader({ odometerPhoto: "odometer", billPhoto: "bills" });
const fuelFields = fuelUpload.fields([
  { name: "odometerPhoto", maxCount: 1 },
  { name: "billPhoto", maxCount: 1 },
]);

router.use(requireAuth);

router.post("/", fuelFields, verifyImageSignature, createFuelEntry);
router.get("/", listFuelEntries);

module.exports = router;
