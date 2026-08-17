const PDFDocument = require("pdfkit");
const Payslip = require("../models/Payslip");
const Employee = require("../models/Employee");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const { generateMonthlyReport } = require("../services/reportService");

const EARNING_KEYS = ["basic", "hra", "conveyance", "medical", "special", "bonus", "incentives", "overtime", "other"];

function sumFields(obj, keys) {
  return keys.reduce((total, key) => total + (Number(obj?.[key]) || 0), 0);
}

// Pulls the same present/absent/paid-leave/etc. breakdown the Reports page
// uses (see reportService.generateMonthlyReport) and reshapes it into the
// payslip's fixed attendance-summary fields. Never throws on its own --
// a missing/broken report just yields all-zero attendance figures rather
// than blocking payslip generation entirely.
async function pullAttendanceSummary(employeeId, year, month) {
  try {
    const report = await generateMonthlyReport(employeeId, year, month);
    const t = report.totals;
    return {
      workingDays: t.scheduledWorkDays,
      presentDays: t.presentDays,
      absentDays: t.absentDays,
      paidLeaveDays: t.paidLeaveDays,
      halfDays: t.halfDays,
      weeklyOffDays: t.weekOffDays,
      holidayDays: t.holidayDays,
    };
  } catch {
    return { workingDays: 0, presentDays: 0, absentDays: 0, paidLeaveDays: 0, halfDays: 0, weeklyOffDays: 0, holidayDays: 0 };
  }
}

function normalizeAmounts(source, keys) {
  const out = {};
  for (const key of keys) out[key] = Math.max(0, Number(source?.[key]) || 0);
  return out;
}

const createPayslip = asyncHandler(async (req, res) => {
  const { employee: employeeId, month, year } = req.body;
  if (!employeeId || !month || !year) throw new ApiError(400, "employee, month, and year are required");

  const employee = await Employee.findById(employeeId);
  if (!employee) throw new ApiError(404, "Employee not found");

  const earnings = normalizeAmounts(req.body.earnings, EARNING_KEYS);
  const grossSalary = sumFields(earnings, EARNING_KEYS);

  const attendanceSummary = await pullAttendanceSummary(employee._id, Number(year), Number(month));

  const status = ["draft", "generated", "paid"].includes(req.body.status) ? req.body.status : "draft";

  const payslip = new Payslip({
    employee: employee._id,
    employeeCode: employee.employeeCode,
    employeeName: employee.name,
    department: employee.department || null,
    designation: employee.designation || null,
    month: Number(month),
    year: Number(year),
    bankName: req.body.bankName || null,
    accountNumber: req.body.accountNumber || null,
    ifscCode: req.body.ifscCode || null,
    panNumber: req.body.panNumber || null,
    pfNumber: req.body.pfNumber || null,
    uanNumber: req.body.uanNumber || null,
    earnings,
    grossSalary,
    netSalary: grossSalary,
    attendanceSummary,
    paymentMethod: req.body.paymentMethod || "bank_transfer",
    paymentDate: req.body.paymentDate || null,
    transactionReference: req.body.transactionReference || null,
    remarks: req.body.remarks || "",
    status,
    generatedBy: status !== "draft" ? req.employee._id : null,
    generatedAt: status !== "draft" ? new Date() : null,
  });

  try {
    await payslip.save();
  } catch (err) {
    if (err.code === 11000) {
      throw new ApiError(400, `A payslip already exists for ${employee.name} for ${month}/${year}. Edit that one instead.`);
    }
    throw err;
  }

  res.status(201).json({ success: true, payslip });
});

const updatePayslip = asyncHandler(async (req, res) => {
  const payslip = await Payslip.findById(req.params.id);
  if (!payslip) throw new ApiError(404, "Payslip not found");

  if (req.body.earnings) payslip.earnings = normalizeAmounts(req.body.earnings, EARNING_KEYS);
  payslip.grossSalary = sumFields(payslip.earnings, EARNING_KEYS);
  payslip.netSalary = payslip.grossSalary;

  for (const field of ["bankName", "accountNumber", "ifscCode", "panNumber", "pfNumber", "uanNumber", "transactionReference", "remarks"]) {
    if (req.body[field] !== undefined) payslip[field] = req.body[field] || null;
  }
  if (req.body.remarks !== undefined) payslip.remarks = req.body.remarks || "";
  if (req.body.paymentMethod !== undefined) payslip.paymentMethod = req.body.paymentMethod;
  if (req.body.paymentDate !== undefined) payslip.paymentDate = req.body.paymentDate || null;

  // Re-pull attendance in case attendance records changed since this
  // payslip was first drafted -- a payslip being edited should reflect the
  // current state, not the stale one from whenever it was first created.
  if (req.body.month !== undefined || req.body.year !== undefined || req.body.refreshAttendance) {
    const month = req.body.month !== undefined ? Number(req.body.month) : payslip.month;
    const year = req.body.year !== undefined ? Number(req.body.year) : payslip.year;
    payslip.month = month;
    payslip.year = year;
    payslip.attendanceSummary = await pullAttendanceSummary(payslip.employee, year, month);
  }

  if (req.body.status !== undefined && ["draft", "generated", "paid"].includes(req.body.status)) {
    const becomingFinal = payslip.status === "draft" && req.body.status !== "draft";
    payslip.status = req.body.status;
    if (becomingFinal) {
      payslip.generatedBy = req.employee._id;
      payslip.generatedAt = new Date();
    }
  }

  try {
    await payslip.save();
  } catch (err) {
    if (err.code === 11000) {
      throw new ApiError(400, "Another payslip already exists for this employee/month/year.");
    }
    throw err;
  }

  res.json({ success: true, payslip });
});

const listPayslips = asyncHandler(async (req, res) => {
  const { month, year, department, status, search, page, limit } = req.query;

  const query = {};
  if (month) query.month = Number(month);
  if (year) query.year = Number(year);
  if (department) query.department = department;
  if (status) query.status = status;
  if (search) {
    const re = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    query.$or = [{ employeeName: re }, { employeeCode: re }];
  }

  const pageNum = Math.max(1, Number(page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(limit) || 20));

  const [payslips, total] = await Promise.all([
    Payslip.find(query)
      .sort({ year: -1, month: -1, employeeName: 1 })
      .skip((pageNum - 1) * pageSize)
      .limit(pageSize),
    Payslip.countDocuments(query),
  ]);

  res.json({ success: true, payslips, total, page: pageNum, limit: pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) });
});

const getPayslip = asyncHandler(async (req, res) => {
  const payslip = await Payslip.findById(req.params.id);
  if (!payslip) throw new ApiError(404, "Payslip not found");
  res.json({ success: true, payslip });
});

const getPayslipsForEmployee = asyncHandler(async (req, res) => {
  const payslips = await Payslip.find({ employee: req.params.employeeId }).sort({ year: -1, month: -1 });
  res.json({ success: true, payslips });
});

const deletePayslip = asyncHandler(async (req, res) => {
  const payslip = await Payslip.findById(req.params.id);
  if (!payslip) throw new ApiError(404, "Payslip not found");
  await payslip.deleteOne();
  res.json({ success: true, message: `Payslip for ${payslip.employeeName} (${payslip.month}/${payslip.year}) deleted.` });
});

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const EARNING_LABELS = {
  basic: "Basic Salary",
  hra: "House Rent Allowance (HRA)",
  conveyance: "Conveyance Allowance",
  medical: "Medical Allowance",
  special: "Special Allowance",
  bonus: "Bonus",
  incentives: "Incentives",
  overtime: "Overtime",
  other: "Other Earnings",
};

function formatCurrency(n) {
  return `Rs. ${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Builds the A4 payslip PDF and streams it straight to the response --
// nothing is written to disk, matching the rest of the app's
// generate-on-request approach (reports/exports aren't cached files either).
const downloadPayslipPdf = asyncHandler(async (req, res) => {
  const payslip = await Payslip.findById(req.params.id);
  if (!payslip) throw new ApiError(404, "Payslip not found");

  const doc = new PDFDocument({ size: "A4", margin: 50 });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="payslip-${payslip.employeeCode}-${payslip.month}-${payslip.year}.pdf"`);
  doc.pipe(res);

  // Header
  doc.fontSize(16).font("Helvetica-Bold").text("AADRIK DISTRIBUTORS PRIVATE LIMITED", { align: "center" });
  doc.fontSize(9).font("Helvetica").fillColor("#555").text("79C, Nattupilliar Koil St, Maskan Chavadi, Seven Wells South, George Town, Chennai, Tamil Nadu 600001", { align: "center" });
  doc.moveDown(0.5);
  doc.fontSize(12).font("Helvetica-Bold").fillColor("#000").text(`Payslip for ${MONTH_NAMES[payslip.month - 1]} ${payslip.year}`, { align: "center" });
  doc.moveDown(1);
  doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor("#ccc").stroke();
  doc.moveDown(0.8);

  // Employee details, two columns
  const empLeft = [
    ["Employee Name", payslip.employeeName],
    ["Employee Code", payslip.employeeCode],
    ["Department", payslip.department || "--"],
    ["Designation", payslip.designation || "--"],
  ];
  const empRight = [
    ["Bank Name", payslip.bankName || "--"],
    ["Account Number", payslip.accountNumber || "--"],
    ["IFSC Code", payslip.ifscCode || "--"],
    ["PAN Number", payslip.panNumber || "--"],
  ];
  const detailTop = doc.y;
  doc.fontSize(9).font("Helvetica-Bold");
  empLeft.forEach(([label, value], i) => {
    doc.font("Helvetica-Bold").text(`${label}:`, 50, detailTop + i * 15, { continued: true, width: 240 });
    doc.font("Helvetica").text(` ${value}`);
  });
  empRight.forEach(([label, value], i) => {
    doc.font("Helvetica-Bold").text(`${label}:`, 310, detailTop + i * 15, { continued: true, width: 240 });
    doc.font("Helvetica").text(` ${value}`);
  });
  doc.y = detailTop + empLeft.length * 15 + 15;

  function drawTable(title, rows, total, totalLabel) {
    doc.font("Helvetica-Bold").fontSize(11).text(title);
    doc.moveDown(0.3);
    const startY = doc.y;
    const colSplit = 380;
    doc.fontSize(9);
    let y = startY;
    rows.forEach(([label, amount]) => {
      doc.font("Helvetica").text(label, 50, y, { width: colSplit - 60 });
      doc.text(formatCurrency(amount), colSplit, y, { width: 165, align: "right" });
      y += 16;
    });
    doc.moveTo(50, y).lineTo(545, y).strokeColor("#ccc").stroke();
    y += 4;
    doc.font("Helvetica-Bold").text(totalLabel, 50, y, { width: colSplit - 60 });
    doc.text(formatCurrency(total), colSplit, y, { width: 165, align: "right" });
    doc.y = y + 22;
  }

  drawTable(
    "EARNINGS",
    EARNING_KEYS.map((k) => [EARNING_LABELS[k], payslip.earnings[k]]),
    payslip.grossSalary,
    "GROSS SALARY"
  );

  // Net salary, highlighted
  doc.rect(50, doc.y, 495, 34).fillAndStroke("#f0f4f0", "#1b5e20");
  doc.fillColor("#1b5e20").font("Helvetica-Bold").fontSize(13).text("NET SALARY", 60, doc.y - 34 + 10, { continued: true, width: 300 });
  doc.text(formatCurrency(payslip.netSalary), 340, doc.y - 24, { width: 195, align: "right" });
  doc.fillColor("#000");
  doc.y += 16;

  // Attendance summary
  doc.moveDown(1.2);
  doc.font("Helvetica-Bold").fontSize(11).text("Attendance Summary");
  doc.moveDown(0.3);
  const att = payslip.attendanceSummary;
  const attRow = [
    ["Working Days", att.workingDays],
    ["Present Days", att.presentDays],
    ["Absent Days", att.absentDays],
    ["Paid Leave", att.paidLeaveDays],
    ["Half Days", att.halfDays],
    ["Weekly Offs", att.weeklyOffDays],
    ["Holidays", att.holidayDays],
  ];
  doc.fontSize(9).font("Helvetica");
  const attY = doc.y;
  attRow.forEach(([label, value], i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    doc.text(`${label}: ${value}`, 50 + col * 125, attY + row * 16, { width: 120 });
  });
  doc.y = attY + Math.ceil(attRow.length / 4) * 16 + 16;

  // Payment details
  doc.font("Helvetica-Bold").fontSize(11).text("Payment Details");
  doc.moveDown(0.3);
  doc.fontSize(9).font("Helvetica");
  doc.text(`Payment Method: ${payslip.paymentMethod.replace("_", " ")}`);
  doc.text(`Payment Date: ${payslip.paymentDate ? new Date(payslip.paymentDate).toLocaleDateString("en-IN") : "--"}`);
  doc.text(`Transaction Reference: ${payslip.transactionReference || "--"}`);
  doc.moveDown(0.8);

  if (payslip.remarks) {
    doc.font("Helvetica-Bold").fontSize(11).text("Remarks");
    doc.font("Helvetica").fontSize(9).text(payslip.remarks);
    doc.moveDown(0.8);
  }

  doc.moveDown(1.5);
  doc.fontSize(9).text("_________________________", 380);
  doc.text("Authorized Signature", 380);

  doc.fontSize(8).fillColor("#888").text("This is a computer generated payslip.", 50, 780, { align: "center", width: 495 });

  doc.end();
});

module.exports = {
  createPayslip,
  updatePayslip,
  listPayslips,
  getPayslip,
  getPayslipsForEmployee,
  deletePayslip,
  downloadPayslipPdf,
};
