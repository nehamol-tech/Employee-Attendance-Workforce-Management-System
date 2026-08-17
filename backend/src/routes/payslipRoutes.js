const express = require("express");
const {
  createPayslip,
  updatePayslip,
  listPayslips,
  getPayslip,
  getPayslipsForEmployee,
  deletePayslip,
  downloadPayslipPdf,
} = require("../controllers/payslipController");
const { requireAuth, requireAdmin } = require("../middleware/auth");

const router = express.Router();

router.use(requireAuth, requireAdmin);

router.get("/", listPayslips);
router.post("/", createPayslip);
router.get("/employee/:employeeId", getPayslipsForEmployee);
router.get("/download/:id", downloadPayslipPdf);
router.get("/:id", getPayslip);
router.put("/:id", updatePayslip);
router.delete("/:id", deletePayslip);

module.exports = router;
