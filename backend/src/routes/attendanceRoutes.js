const express = require("express");
const { punchIn, punchOut, today, history } = require("../controllers/attendanceController");
const { requireAuth } = require("../middleware/auth");
const { multiUploader, verifyImageSignature } = require("../middleware/upload");

const router = express.Router();

const punchUpload = multiUploader({ selfie: "selfies", odometerPhoto: "odometer" });
const punchFields = punchUpload.fields([
  { name: "selfie", maxCount: 1 },
  { name: "odometerPhoto", maxCount: 1 },
]);

router.use(requireAuth);

router.post("/punch-in", punchFields, verifyImageSignature, punchIn);
router.post("/punch-out", punchFields, verifyImageSignature, punchOut);
router.get("/today", today);
router.get("/history", history);

module.exports = router;
