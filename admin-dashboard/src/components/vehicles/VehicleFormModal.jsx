import { useState } from "react";
import Modal from "../Modal";
import { createVehicle, updateVehicle } from "../../api/vehicles";

const VEHICLE_TYPES = ["car", "bike", "van", "truck", "other"];

function validate(form, isEdit) {
  const errors = {};
  if (!isEdit && !form.vehicleNumber.trim()) errors.vehicleNumber = "Vehicle number is required";
  if (form.tankCapacityLitres.trim() && (Number.isNaN(Number(form.tankCapacityLitres)) || Number(form.tankCapacityLitres) <= 0)) {
    errors.tankCapacityLitres = "Enter a valid positive number";
  }
  return errors;
}

// Handles both "Add Vehicle" and "Edit Vehicle". vehicleNumber is locked
// once created -- the backend's PATCH endpoint doesn't accept changes to it,
// only the create endpoint does, so editing it here would silently no-op.
export default function VehicleFormModal({ mode, vehicle, onClose, onCreated, onUpdated }) {
  const isEdit = mode === "edit";

  const [form, setForm] = useState({
    vehicleNumber: vehicle?.vehicleNumber || "",
    model: vehicle?.model || "",
    type: vehicle?.type || "other",
    tankCapacityLitres: vehicle?.tankCapacityLitres != null ? String(vehicle.tankCapacityLitres) : "",
    status: vehicle?.status || "active",
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);

  function setField(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const validationErrors = validate(form, isEdit);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const payload = {
        model: form.model.trim() || null,
        type: form.type,
        tankCapacityLitres: form.tankCapacityLitres.trim() ? Number(form.tankCapacityLitres) : null,
      };

      if (isEdit) {
        const updated = await updateVehicle(vehicle._id, { ...payload, status: form.status });
        onUpdated(updated);
      } else {
        const created = await createVehicle({ ...payload, vehicleNumber: form.vehicleNumber.trim() });
        onCreated(created);
      }
    } catch (err) {
      setFormError(err.response?.data?.message || err.message || "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal title={isEdit ? "Edit Vehicle" : "Add Vehicle"} onClose={onClose} width={480}>
      <form onSubmit={handleSubmit} className="employee-form">
        <div className="field">
          <label htmlFor="vf-number">Vehicle number</label>
          <input
            id="vf-number"
            value={form.vehicleNumber}
            onChange={(e) => setField("vehicleNumber", e.target.value.toUpperCase())}
            placeholder="MH12AB1234"
            disabled={isEdit}
            autoFocus={!isEdit}
          />
          {errors.vehicleNumber && <span className="error-text">{errors.vehicleNumber}</span>}
        </div>

        <div className="form-row">
          <div className="field">
            <label htmlFor="vf-model">Model (optional)</label>
            <input id="vf-model" value={form.model} onChange={(e) => setField("model", e.target.value)} placeholder="Bajaj Pulsar 150" />
          </div>
          <div className="field">
            <label htmlFor="vf-type">Type</label>
            <select id="vf-type" value={form.type} onChange={(e) => setField("type", e.target.value)}>
              {VEHICLE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t[0].toUpperCase() + t.slice(1)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="form-row">
          <div className="field">
            <label htmlFor="vf-tank">Tank capacity (litres, optional)</label>
            <input
              id="vf-tank"
              value={form.tankCapacityLitres}
              onChange={(e) => setField("tankCapacityLitres", e.target.value)}
              placeholder="45"
              inputMode="decimal"
            />
            {errors.tankCapacityLitres && <span className="error-text">{errors.tankCapacityLitres}</span>}
          </div>

          {isEdit && (
            <div className="field">
              <label htmlFor="vf-status">Status</label>
              <select id="vf-status" value={form.status} onChange={(e) => setField("status", e.target.value)}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          )}
        </div>

        {isEdit && (
          <p className="text-muted" style={{ fontSize: 12 }}>
            Employee assignment is managed from the Employees page, not here.
          </p>
        )}

        {formError && <p className="error-text">{formError}</p>}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button type="submit" className="btn" disabled={submitting}>
            {submitting ? "Saving..." : isEdit ? "Save changes" : "Add vehicle"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
