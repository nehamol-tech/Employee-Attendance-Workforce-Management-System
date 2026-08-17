const express = require("express");
const { createHoliday, listHolidays, deleteHoliday } = require("../controllers/holidayController");
const { requireAuth, requireAdmin } = require("../middleware/auth");

const router = express.Router();

router.use(requireAuth);

router.get("/", listHolidays);
router.post("/", requireAdmin, createHoliday);
router.delete("/:id", requireAdmin, deleteHoliday);

module.exports = router;
