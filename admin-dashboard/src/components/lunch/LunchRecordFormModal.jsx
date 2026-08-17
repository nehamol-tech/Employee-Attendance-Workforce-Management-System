import { useState } from "react";
import Modal from "../Modal";
import { createLunchRecord, updateLunchRecord } from "../../api/lunch";

// Lunch times are recorded in IST regardless of the admin's own machine
// timezone (see backend/src/utils/dateUtil.js TIMEZONE) -- formatting an
// existing record's time into the "HH:mm" an <input type="time"> expects
// has to go through that same zone, not the browser's local one, or the
// prefilled value would silently drift for anyone outside IST.
function toHHMM(iso) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

function formatDuration(mins) {
  if (mins == null) return null;
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

// previewMinutes mirrors backend/src/services/lunchService.js#computeDuration
// so the admin sees the duration update live, before saving.
function previewMinutes(lunchOutHHmm, lunchInHHmm) {
  if (!lunchOutHHmm || !lunchInHHmm) return null;
  const [outH, outM] = lunchOutHHmm.split(":").map(Number);
  const [inH, inM] = lunchInHHmm.split(":").map(Number);
  const mins = inH * 60 + inM - (outH * 60 + outM);
  return mins >= 0 ? mins : null;
}

export default function LunchRecordFormModal({ employee, date, record, onClose, onSaved }) {
  const isEdit = !!record;
  const [lunchOutTime, setLunchOutTime] = useState(toHHMM(record?.lunchOut));
  const [lunchInTime, setLunchInTime] = useState(toHHMM(record?.lunchIn));
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);

  const preview = previewMinutes(lunchOutTime, lunchInTime);
  const orderInvalid = lunchOutTime && lunchInTime && preview === null;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!lunchOutTime && !lunchInTime) {
      setFormError("Enter at least Lunch Out or Lunch In");
      return;
    }
    if (orderInvalid) {
      setFormError("Lunch In cannot be earlier than Lunch Out");
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const saved = isEdit
        ? await updateLunchRecord(record._id, { lunchOutTime: lunchOutTime || "", lunchInTime: lunchInTime || "" })
        : await createLunchRecord({ employee: employee._id, date, lunchOutTime, lunchInTime });
      onSaved(saved);
    } catch (err) {
      setFormError(err.response?.data?.message || err.message || "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal title={isEdit ? "Edit Lunch Record" : "Add Lunch Record"} onClose={onClose} width={420}>
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontWeight: 600, color: "var(--text-h)" }}>{employee.name}</div>
        <div className="text-muted" style={{ fontSize: 12 }}>
          {employee.employeeCode} &middot; {date}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="employee-form">
        <div className="form-row" style={{ display: "flex", gap: 12 }}>
          <div className="field">
            <label htmlFor="lr-out">Lunch Out</label>
            <input id="lr-out" type="time" value={lunchOutTime} onChange={(e) => setLunchOutTime(e.target.value)} autoFocus />
          </div>
          <div className="field">
            <label htmlFor="lr-in">Lunch In</label>
            <input id="lr-in" type="time" value={lunchInTime} onChange={(e) => setLunchInTime(e.target.value)} />
          </div>
        </div>

        <div className="field">
          <label>Duration</label>
          <div style={{ padding: "9px 0", color: "var(--text-h)", fontWeight: 600 }}>
            {orderInvalid ? (
              <span className="error-text">Lunch In is before Lunch Out</span>
            ) : (
              formatDuration(preview) || <span className="text-muted">--</span>
            )}
          </div>
        </div>

        {formError && <p className="error-text">{formError}</p>}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button type="submit" className="btn" disabled={submitting || orderInvalid}>
            {submitting ? "Saving..." : "Save"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
