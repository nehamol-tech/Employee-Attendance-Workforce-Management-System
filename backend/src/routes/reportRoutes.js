const express = require("express");
const { getEmployeeReport, getFleetReport, getFuelSummary } = require("../controllers/reportController");
const { requireAuth, requireAdmin } = require("../middleware/auth");

const router = express.Router();

router.use(requireAuth);

router.get("/employee", getEmployeeReport);
router.get("/fleet", requireAdmin, getFleetReport);
router.get("/fuel-summary", requireAdmin, getFuelSummary);

module.exports = router;
