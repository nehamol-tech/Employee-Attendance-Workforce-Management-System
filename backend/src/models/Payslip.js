const mongoose = require("mongoose");

// Each named line item is its own field (not a generic key/value map) so the
// PDF/view layouts can lay them out in a fixed, predictable order -- matches
// how Attendance/FuelEntry model their own fixed sets of fields.
const earningsSchema = new mongoose.Schema(
  {
    basic: { type: Number, default: 0 },
    hra: { type: Number, default: 0 },
    conveyance: { type: Number, default: 0 },
    medical: { type: Number, default: 0 },
    special: { type: Number, default: 0 },
    bonus: { type: Number, default: 0 },
    incentives: { type: Number, default: 0 },
    overtime: { type: Number, default: 0 },
    other: { type: Number, default: 0 },
  },
  { _id: false }
);

// Snapshotted at generation time from the report engine (see
// reportService.generateMonthlyReport) -- deliberately NOT recomputed live
// on every read, so a payslip's printed attendance figures stay stable even
// if attendance records for that month are edited afterward.
const attendanceSummarySchema = new mongoose.Schema(
  {
    workingDays: { type: Number, default: 0 },
    presentDays: { type: Number, default: 0 },
    absentDays: { type: Number, default: 0 },
    paidLeaveDays: { type: Number, default: 0 },
    halfDays: { type: Number, default: 0 },
    weeklyOffDays: { type: Number, default: 0 },
    holidayDays: { type: Number, default: 0 },
  },
  { _id: false }
);

const payslipSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true },
    // Denormalized snapshot of employee identity/role at generation time --
    // a payslip must keep reading correctly even if the employee is later
    // renamed, moved departments, or deleted outright (see
    // employeeController.deleteEmployee, which intentionally does NOT touch
    // Payslip -- payroll records must survive an employee leaving).
    employeeCode: { type: String, required: true },
    employeeName: { type: String, required: true },
    department: { type: String, default: null },
    designation: { type: String, default: null },

    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true },

    bankName: { type: String, default: null },
    accountNumber: { type: String, default: null },
    ifscCode: { type: String, default: null },
    panNumber: { type: String, default: null },
    pfNumber: { type: String, default: null },
    uanNumber: { type: String, default: null },

    earnings: { type: earningsSchema, default: () => ({}) },
    // Server-computed from earnings on every save (see payslipController) --
    // never trusted from the client, same reasoning as Attendance's
    // server-side minute calculations. No deductions in this module, so
    // netSalary always equals grossSalary; kept as its own field anyway
    // since the table/view/PDF all read netSalary directly.
    grossSalary: { type: Number, default: 0 },
    netSalary: { type: Number, default: 0 },

    attendanceSummary: { type: attendanceSummarySchema, default: () => ({}) },

    paymentMethod: { type: String, enum: ["bank_transfer", "cash", "cheque", "upi"], default: "bank_transfer" },
    paymentDate: { type: Date, default: null },
    transactionReference: { type: String, default: null },

    remarks: { type: String, default: "" },

    status: { type: String, enum: ["draft", "generated", "paid"], default: "draft" },

    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", default: null },
    generatedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// One payslip per employee per month -- generating again for the same
// month is an edit (PUT), not a second record.
payslipSchema.index({ employee: 1, year: 1, month: 1 }, { unique: true });

module.exports = mongoose.model("Payslip", payslipSchema);
