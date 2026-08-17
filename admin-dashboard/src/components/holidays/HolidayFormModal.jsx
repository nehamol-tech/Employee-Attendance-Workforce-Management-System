import { useState } from "react";
import Modal from "../Modal";
import { createHoliday } from "../../api/holidays";

// Add-only -- the backend has no PATCH /holidays/:id, just create and
// delete, so editing a holiday means deleting it and adding the correction.
export default function HolidayFormModal({ existingDates, onClose, onCreated }) {
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    const validationErrors = {};
    if (!date) validationErrors.date = "Date is required";
    else if (existingDates.has(date)) validationErrors.date = "A holiday is already recorded on this date";
    if (!name.trim()) validationErrors.name = "Name is required";
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const created = await createHoliday({ date, name: name.trim() });
      onCreated(created);
    } catch (err) {
      setFormError(err.response?.data?.message || err.message || "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal title="Add Holiday" onClose={onClose} width={420}>
      <form onSubmit={handleSubmit} className="employee-form">
        <div className="field">
          <label htmlFor="hf-date">Date</label>
          <input
            id="hf-date"
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setErrors((er) => ({ ...er, date: undefined }));
            }}
            autoFocus
          />
          {errors.date && <span className="error-text">{errors.date}</span>}
        </div>

        <div className="field">
          <label htmlFor="hf-name">Name</label>
          <input
            id="hf-name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setErrors((er) => ({ ...er, name: undefined }));
            }}
            placeholder="Independence Day"
          />
          {errors.name && <span className="error-text">{errors.name}</span>}
        </div>

        {formError && <p className="error-text">{formError}</p>}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button type="submit" className="btn" disabled={submitting}>
            {submitting ? "Saving..." : "Add holiday"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
