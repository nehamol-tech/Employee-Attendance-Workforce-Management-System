import Modal from "../Modal";
import { MONTH_NAMES, EARNING_FIELDS, STATUS_LABELS, PAYMENT_METHOD_LABELS, formatCurrency } from "../../utils/payslipHelpers";

const ATTENDANCE_ROWS = [
  ["workingDays", "Working Days"],
  ["presentDays", "Present Days"],
  ["absentDays", "Absent Days"],
  ["paidLeaveDays", "Paid Leave"],
  ["halfDays", "Half Days"],
  ["weeklyOffDays", "Weekly Offs"],
  ["holidayDays", "Holidays"],
];

// Renders a saved Payslip document OR the lightweight preview object
// PayslipFormModal builds from unsaved form state -- both share the same
// shape (employeeName, earnings, totals, attendanceSummary...),
// so this component doesn't need to know which one it got.
export default function PayslipViewModal({ payslip, onClose, onDownload }) {
  const att = payslip.attendanceSummary || {};

  return (
    <Modal title="Payslip" onClose={onClose} width={820}>
      <div className="payslip-sheet">
        <div className="payslip-header">
          <img src="/favicon.svg" alt="" className="payslip-logo" />
          <div>
            <div className="payslip-company-name">AADRIK DISTRIBUTORS PRIVATE LIMITED</div>
            <div className="payslip-company-address">
              79C, Nattupilliar Koil St, Maskan Chavadi, Seven Wells South, George Town, Chennai, Tamil Nadu 600001
            </div>
          </div>
        </div>

        <div className="payslip-month">
          Payslip for {MONTH_NAMES[payslip.month - 1]} {payslip.year}
        </div>

        <div className="detail-grid" style={{ gridTemplateColumns: "140px 1fr 140px 1fr", marginBottom: 16 }}>
          <dt>Employee</dt>
          <dd>{payslip.employeeName}</dd>
          <dt>Employee Code</dt>
          <dd>{payslip.employeeCode}</dd>
          <dt>Department</dt>
          <dd>{payslip.department || "--"}</dd>
          <dt>Designation</dt>
          <dd>{payslip.designation || "--"}</dd>
          <dt>Bank Name</dt>
          <dd>{payslip.bankName || "--"}</dd>
          <dt>Account Number</dt>
          <dd>{payslip.accountNumber || "--"}</dd>
          <dt>IFSC Code</dt>
          <dd>{payslip.ifscCode || "--"}</dd>
          <dt>PAN Number</dt>
          <dd>{payslip.panNumber || "--"}</dd>
          <dt>PF Number</dt>
          <dd>{payslip.pfNumber || "--"}</dd>
          <dt>UAN Number</dt>
          <dd>{payslip.uanNumber || "--"}</dd>
          <dt>Status</dt>
          <dd>{STATUS_LABELS[payslip.status] || payslip.status}</dd>
        </div>

        <div className="salary-breakdown">
          <div className="salary-table">
            <div className="salary-table-title">Earnings</div>
            {EARNING_FIELDS.map((f) => (
              <div className="salary-row" key={f.key}>
                <span>{f.label}</span>
                <span>{formatCurrency(payslip.earnings?.[f.key])}</span>
              </div>
            ))}
            <div className="salary-row salary-total">
              <span>GROSS SALARY</span>
              <span>{formatCurrency(payslip.grossSalary)}</span>
            </div>
          </div>
        </div>

        <div className="net-salary-card">
          <span>NET SALARY</span>
          <span>{formatCurrency(payslip.netSalary)}</span>
        </div>

        <h3 style={{ marginTop: 20 }}>Attendance Summary</h3>
        <div className="attendance-summary-grid">
          {ATTENDANCE_ROWS.map(([key, label]) => (
            <div key={key} className="attendance-summary-item">
              <span className="attendance-summary-value">{att[key] ?? "--"}</span>
              <span className="attendance-summary-label">{label}</span>
            </div>
          ))}
        </div>

        <h3 style={{ marginTop: 20 }}>Payment Details</h3>
        <div className="detail-grid" style={{ gridTemplateColumns: "140px 1fr 140px 1fr" }}>
          <dt>Payment Method</dt>
          <dd>{PAYMENT_METHOD_LABELS[payslip.paymentMethod] || "--"}</dd>
          <dt>Payment Date</dt>
          <dd>{payslip.paymentDate ? new Date(payslip.paymentDate).toLocaleDateString("en-IN") : "--"}</dd>
          <dt>Transaction Ref.</dt>
          <dd style={{ gridColumn: "span 3" }}>{payslip.transactionReference || "--"}</dd>
        </div>

        {payslip.remarks && (
          <>
            <h3 style={{ marginTop: 20 }}>Remarks</h3>
            <p>{payslip.remarks}</p>
          </>
        )}

        <div className="payslip-signature">
          <div className="payslip-signature-line" />
          <span>Authorized Signature</span>
        </div>

        <p className="payslip-footer-note">This is a computer generated payslip.</p>
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Close
        </button>
        {onDownload && (
          <button type="button" className="btn" onClick={onDownload}>
            Download PDF
          </button>
        )}
      </div>
    </Modal>
  );
}
