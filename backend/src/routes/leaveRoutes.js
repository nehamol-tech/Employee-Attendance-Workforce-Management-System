const express = require("express");
const { applyLeave, listLeaves, reviewLeave } = require("../controllers/leaveController");
const { requireAuth, requireAdmin } = require("../middleware/auth");

const router = express.Router();

router.use(requireAuth);

router.post("/", applyLeave);
router.get("/", listLeaves);
router.post("/:id/review", requireAdmin, reviewLeave);

module.exports = router;
