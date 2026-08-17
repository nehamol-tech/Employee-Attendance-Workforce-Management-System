import { useState } from "react";
import Modal from "../Modal";
import { reviewLeave } from "../../api/leaves";

// Shared by both Approve and Reject -- same shape of confirmation, just a
// different decision value, label, and button color. reviewNote is optional
// on the backend for both decisions, but giving the admin a place to leave
// one (e.g. why a request was rejected) is worth the extra field.
export default function LeaveReviewDialog({ leave, decision, employeeLabel, summary, onClose, onDone }) {
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const isApprove = decision === "approved";

  async function handleConfirm() {
    setSubmitting(true);
    setError(null);
    try {
      const updated = await reviewLeave(leave._id, decision, note.trim());
      onDone(updated);
    } catch (err) {
      setError(err.response?.data?.message || "Could not submit the review. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal title={isApprove ? "Approve request" : "Reject request"} onClose={onClose} width={440}>
      <p style={{ marginBottom: 4 }}>
        <strong>{employeeLabel}</strong>
      </p>
      <p style={{ marginBottom: 16, color: "var(--text-muted)" }}>{summary}</p>

      <div className="field">
        <label htmlFor="review-note">Note {isApprove ? "(optional)" : "(optional, shown to the employee)"}</label>
        <textarea
          id="review-note"
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={isApprove ? "Add a note for the employee..." : "e.g. reason for rejection..."}
        />
      </div>

      {error && (
        <p className="error-text" style={{ marginTop: 12 }}>
          {error}
        </p>
      )}

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
          Cancel
        </button>
        <button type="button" className={isApprove ? "btn" : "btn btn-danger"} onClick={handleConfirm} disabled={submitting}>
          {submitting ? "Submitting..." : isApprove ? "Approve" : "Reject"}
        </button>
      </div>
    </Modal>
  );
}
