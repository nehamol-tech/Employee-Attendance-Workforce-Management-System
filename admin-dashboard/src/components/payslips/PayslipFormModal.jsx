import { useEffect, useMemo, useState } from "react";
import Modal from "../Modal";
import PayslipViewModal from "./PayslipViewModal";
import { createPayslip, updatePayslip, downloadPayslipPdf } from "../../api/payslips";
import { getEmployeeReport } from "../../api/reports";
import { MONTH_NAMES, EARNING_FIELDS, formatCurrency, sumFields } from "../../utils/payslipHelpers";

const CURRENT_YEAR = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: 6 }, (_, i) => CURRENT_YEAR - i + 1);

const EMPTY_EARNINGS = Object.fromEntries(EARNING_FIELDS.map((f) => [f.key, ""]));

function toAmountMap(source, fields, fallbackEmpty) {
  if (!source) return fallbackEmpty;
  return Object.fromEntries(fields.map((f) => [f.key, source[f.key] ? String(source[f.key]) : ""]));
}

const ATTENDANCE_ROWS = [
  ["workingDays", "Working Days"],
  ["presentDays", "Present Days"],
  ["absentDays", "Absent Days"],
  ["paidLeaveDays", "Paid Leave"],
  ["halfDays", "Half Days"],
  ["weeklyOffDays", "Weekly Offs"],
  ["holidayDays", "Holidays"],
];

export default function PayslipFormModal({ mode, payslip, employees, onClose, onSaved }) {
  const isEdit = mode === "edit";

  const [employeeId, setEmployeeId] = useState(payslip?.employee || "");
  const selectedEmployee = employees.find((e) => e._id === employeeId) || null;

  const [month, setMonth] = useState(payslip?.month || new Date().getMonth() + 1);
  const [year, setYear] = useState(payslip?.year || CURRENT_YEAR);

  const [bankName, setBankName] = useState(payslip?.bankName || "");
  const [accountNumber, setAccountNumber] = useState(payslip?.accountNumber || "");
  const [ifscCode, setIfscCode] = useState(payslip?.ifscCode || "");
  const [panNumber, setPanNumber] = useState(payslip?.panNumber || "");
  const [pfNumber, setPfNumber] = useState(payslip?.pfNumber || "");
  const [uanNumber, setUanNumber] = useState(payslip?.uanNumber || "");
  const [paymentDate, setPaymentDate] = useState(payslip?.paymentDate ? payslip.paymentDate.slice(0, 10) : "");
  const [paymentMethod, setPaymentMethod] = useState(payslip?.paymentMethod || "bank_transfer");
  const [transactionReference, setTransactionReference] = useState(payslip?.transactionReference || "");

  const [earnings, setEarnings] = useState(() => toAmountMap(payslip?.earnings, EARNING_FIELDS, EMPTY_EARNINGS));
  const [remarks, setRemarks] = useState(payslip?.remarks || "");

  const [attendance, setAttendance] = useState(payslip?.attendanceSummary || null);
  const [attendanceLoading, setAttendanceLoading] = useState(false);

  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(null); // "draft" | "generated" | null
  const [preview, setPreview] = useState(false);

  // Live preview of the attendance breakdown for the selected employee/month
  // -- pulled from the same report engine the Reports page uses, so what's
  // shown here before saving matches what actually gets stored on the payslip.
  useEffect(() => {
    if (!employeeId || !month || !year) {
      setAttendance(null);
      return;
    }
    let ignore = false;
    setAttendanceLoading(true);
    getEmployeeReport(employeeId, year, month)
      .then((report) => {
        if (ignore) return;
        const t = report.totals;
        setAttendance({
          workingDays: t.scheduledWorkDays,
          presentDays: t.presentDays,
          absentDays: t.absentDays,
          paidLeaveDays: t.paidLeaveDays,
          halfDays: t.halfDays,
          weeklyOffDays: t.weekOffDays,
          holidayDays: t.holidayDays,
        });
      })
      .catch(() => {
        if (!ignore) setAttendance(null);
      })
      .finally(() => {
        if (!ignore) setAttendanceLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [employeeId, month, year]);

  const grossSalary = useMemo(() => sumFields(earnings, EARNING_FIELDS), [earnings]);
  const netSalary = grossSalary;

  function setEarningField(key, value) {
    setEarnings((e) => ({ ...e, [key]: value }));
  }

  function validate() {
    const errs = {};
    if (!employeeId) errs.employeeId = "Select an employee";
    if (!month || month < 1 || month > 12) errs.month = "Select a valid month";
    if (!year) errs.year = "Select a valid year";
    return errs;
  }

  function buildPayload() {
    return {
      employee: employeeId,
      month: Number(month),
      year: Number(year),
      bankName: bankName.trim() || null,
      accountNumber: accountNumber.trim() || null,
      ifscCode: ifscCode.trim() || null,
      panNumber: panNumber.trim() || null,
      pfNumber: pfNumber.trim() || null,
      uanNumber: uanNumber.trim() || null,
      paymentDate: paymentDate || null,
      paymentMethod,
      transactionReference: transactionReference.trim() || null,
      earnings: Object.fromEntries(EARNING_FIELDS.map((f) => [f.key, Number(earnings[f.key]) || 0])),
      remarks: remarks.trim(),
      refreshAttendance: true,
    };
  }

  async function handleSubmit(status) {
    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setSubmitting(status);
    setFormError(null);
    try {
      const payload = { ...buildPayload(), status };
      if (isEdit) {
        await updatePayslip(payslip._id, payload);
      } else {
        await createPayslip(payload);
      }
      onSaved();
    } catch (err) {
      setFormError(err.response?.data?.message || err.message || "Something went wrong. Please try again.");
    } finally {
      setSubmitting(null);
    }
  }

  async function handleDownload() {
    if (!payslip?._id) return;
    try {
      await downloadPayslipPdf(payslip._id, `payslip-${payslip.employeeCode}-${MONTH_NAMES[month - 1]}-${year}.pdf`);
    } catch {
      setFormError("Could not download PDF");
    }
  }

  // A lightweight payslip-shaped object built from current form state, so
  // "Preview" works even before the first save (nothing to fetch from the
  // server yet for a brand-new payslip).
  const previewData = {
    employeeName: selectedEmployee?.name || payslip?.employeeName || "",
    employeeCode: selectedEmployee?.employeeCode || payslip?.employeeCode || "",
    department: selectedEmployee?.department || payslip?.department || null,
    designation: selectedEmployee?.designation || payslip?.designation || null,
    month: Number(month),
    year: Number(year),
    bankName, accountNumber, ifscCode, panNumber, pfNumber, uanNumber,
    paymentMethod, paymentDate, transactionReference,
    earnings: Object.fromEntries(EARNING_FIELDS.map((f) => [f.key, Number(earnings[f.key]) || 0])),
    grossSalary,
    netSalary,
    attendanceSummary: attendance || { workingDays: 0, presentDays: 0, absentDays: 0, paidLeaveDays: 0, halfDays: 0, weeklyOffDays: 0, holidayDays: 0 },
    remarks,
    status: payslip?.status || "draft",
  };

  return (
    <>
      <Modal title={isEdit ? "Edit Payslip" : "Generate Payslip"} onClose={onClose} width={880}>
        <div className="employee-form">
          <h3>Employee Details</h3>
          <div className="form-row">
            <div className="field">
              <label htmlFor="ps-employee">Employee</label>
              <select
                id="ps-employee"
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                disabled={isEdit}
              >
                <option value="">Select employee...</option>
                {employees.map((e) => (
                  <option key={e._id} value={e._id}>
                    {e.name} ({e.employeeCode})
                  </option>
                ))}
              </select>
              {errors.employeeId && <span className="error-text">{errors.employeeId}</span>}
            </div>
            <div className="field">
              <label>Employee Code</label>
              <input value={selectedEmployee?.employeeCode || payslip?.employeeCode || ""} disabled />
            </div>
          </div>
          <div className="form-row">
            <div className="field">
              <label>Department</label>
              <input value={selectedEmployee?.department || payslip?.department || "--"} disabled />
            </div>
            <div className="field">
              <label>Designation</label>
              <input value={selectedEmployee?.designation || payslip?.designation || "--"} disabled />
            </div>
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="ps-bank">Bank Name</label>
              <input id="ps-bank" value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="State Bank of India" />
            </div>
            <div className="field">
              <label htmlFor="ps-account">Account Number</label>
              <input id="ps-account" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} />
            </div>
          </div>
          <div className="form-row">
            <div className="field">
              <label htmlFor="ps-ifsc">IFSC Code</label>
              <input id="ps-ifsc" value={ifscCode} onChange={(e) => setIfscCode(e.target.value.toUpperCase())} />
            </div>
            <div className="field">
              <label htmlFor="ps-pan">PAN Number</label>
              <input id="ps-pan" value={panNumber} onChange={(e) => setPanNumber(e.target.value.toUpperCase())} />
            </div>
          </div>
          <div className="form-row">
            <div className="field">
              <label htmlFor="ps-pf">PF Number</label>
              <input id="ps-pf" value={pfNumber} onChange={(e) => setPfNumber(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="ps-uan">UAN Number</label>
              <input id="ps-uan" value={uanNumber} onChange={(e) => setUanNumber(e.target.value)} />
            </div>
          </div>

          <div className="form-row">
            <div className="field">
              <label htmlFor="ps-month">Salary Month</label>
              <select id="ps-month" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
                {MONTH_NAMES.map((name, i) => (
                  <option key={name} value={i + 1}>
                    {name}
                  </option>
                ))}
              </select>
              {errors.month && <span className="error-text">{errors.month}</span>}
            </div>
            <div className="field">
              <label htmlFor="ps-year">Salary Year</label>
              <select id="ps-year" value={year} onChange={(e) => setYear(Number(e.target.value))}>
                {YEAR_OPTIONS.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
              {errors.year && <span className="error-text">{errors.year}</span>}
            </div>
          </div>
          <div className="form-row">
            <div className="field">
              <label htmlFor="ps-paydate">Payment Date</label>
              <input id="ps-paydate" type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="ps-paymethod">Payment Method</label>
              <select id="ps-paymethod" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cash">Cash</option>
                <option value="cheque">Cheque</option>
                <option value="upi">UPI</option>
              </select>
            </div>
          </div>
          <div className="field">
            <label htmlFor="ps-txn">Transaction Reference</label>
            <input id="ps-txn" value={transactionReference} onChange={(e) => setTransactionReference(e.target.value)} placeholder="UTR / cheque number" />
          </div>

          <h3 style={{ marginTop: 8 }}>Salary Breakdown</h3>
          <div className="salary-breakdown">
            <div className="salary-table">
              <div className="salary-table-title">Earnings</div>
              {EARNING_FIELDS.map((f) => (
                <div className="salary-row" key={f.key}>
                  <label htmlFor={`earn-${f.key}`}>{f.label}</label>
                  <input
                    id={`earn-${f.key}`}
                    type="number"
                    min="0"
                    step="0.01"
                    value={earnings[f.key]}
                    onChange={(e) => setEarningField(f.key, e.target.value)}
                    placeholder="0.00"
                  />
                </div>
              ))}
              <div className="salary-row salary-total">
                <span>GROSS SALARY</span>
                <span>{formatCurrency(grossSalary)}</span>
              </div>
            </div>
          </div>

          <div className="net-salary-card">
            <span>NET SALARY</span>
            <span>{formatCurrency(netSalary)}</span>
          </div>

          <h3 style={{ marginTop: 8 }}>Attendance Summary</h3>
          <p className="text-muted" style={{ fontSize: 12, marginTop: -8 }}>
            Pulled automatically from the attendance module for the selected employee and month.
          </p>
          <div className="attendance-summary-grid">
            {attendanceLoading ? (
              <span className="text-muted">Loading attendance...</span>
            ) : attendance ? (
              ATTENDANCE_ROWS.map(([key, label]) => (
                <div key={key} className="attendance-summary-item">
                  <span className="attendance-summary-value">{attendance[key]}</span>
                  <span className="attendance-summary-label">{label}</span>
                </div>
              ))
            ) : (
              <span className="text-muted">Select an employee, month, and year to load attendance.</span>
            )}
          </div>

          <div className="field">
            <label htmlFor="ps-remarks">Remarks</label>
            <textarea id="ps-remarks" rows={4} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
          </div>

          {formError && <p className="error-text">{formError}</p>}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={!!submitting}>
              Cancel
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setPreview(true)} disabled={!!submitting}>
              Preview
            </button>
            {isEdit && (
              <button type="button" className="btn btn-secondary" onClick={handleDownload} disabled={!!submitting}>
                Download PDF
              </button>
            )}
            <button type="button" className="btn btn-secondary" onClick={() => handleSubmit("draft")} disabled={!!submitting}>
              {submitting === "draft" ? "Saving..." : "Save Draft"}
            </button>
            <button type="button" className="btn" onClick={() => handleSubmit("generated")} disabled={!!submitting}>
              {submitting === "generated" ? "Generating..." : "Generate Payslip"}
            </button>
          </div>
        </div>
      </Modal>

      {preview && <PayslipViewModal payslip={previewData} onClose={() => setPreview(false)} />}
    </>
  );
}
