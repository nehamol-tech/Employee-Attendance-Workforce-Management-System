const express = require("express");
const { createLunchRecord, listLunchRecords, updateLunchRecord } = require("../controllers/lunchController");
const { requireAuth, requireAdmin } = require("../middleware/auth");

const router = express.Router();

// Admin-only, in full -- employees have no lunch feature at all (the admin
// manually records everyone's actual lunch timings; see lunchController.js).
router.use(requireAuth, requireAdmin);

router.post("/", createLunchRecord);
router.get("/", listLunchRecords);
router.patch("/:id", updateLunchRecord);

module.exports = router;
