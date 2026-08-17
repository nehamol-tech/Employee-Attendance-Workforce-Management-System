import { useState } from "react";
import Modal from "../Modal";
import { createOfficeLocation, updateOfficeLocation } from "../../api/officeLocations";

function validate(form) {
  const errors = {};
  if (!form.name.trim()) errors.name = "Name is required";
  if (form.latitude.trim() === "" || Number.isNaN(Number(form.latitude)) || Math.abs(Number(form.latitude)) > 90) {
    errors.latitude = "Enter a valid latitude (-90 to 90)";
  }
  if (form.longitude.trim() === "" || Number.isNaN(Number(form.longitude)) || Math.abs(Number(form.longitude)) > 180) {
    errors.longitude = "Enter a valid longitude (-180 to 180)";
  }
  if (form.radiusMeters.trim() === "" || Number.isNaN(Number(form.radiusMeters)) || Number(form.radiusMeters) <= 0) {
    errors.radiusMeters = "Enter a valid positive radius in metres";
  }
  return errors;
}

// Handles both "Add Office Location" and "Edit Office Location".
export default function OfficeLocationFormModal({ mode, officeLocation, onClose, onCreated, onUpdated }) {
  const isEdit = mode === "edit";

  const [form, setForm] = useState({
    name: officeLocation?.name || "",
    address: officeLocation?.address || "",
    latitude: officeLocation?.latitude != null ? String(officeLocation.latitude) : "",
    longitude: officeLocation?.longitude != null ? String(officeLocation.longitude) : "",
    radiusMeters: officeLocation?.radiusMeters != null ? String(officeLocation.radiusMeters) : "200",
    isActive: officeLocation?.isActive ?? true,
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
    const validationErrors = validate(form);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const payload = {
        name: form.name.trim(),
        address: form.address.trim(),
        latitude: Number(form.latitude),
        longitude: Number(form.longitude),
        radiusMeters: Number(form.radiusMeters),
      };

      if (isEdit) {
        const updated = await updateOfficeLocation(officeLocation._id, { ...payload, isActive: form.isActive });
        onUpdated(updated);
      } else {
        const created = await createOfficeLocation(payload);
        onCreated(created);
      }
    } catch (err) {
      setFormError(err.response?.data?.message || err.message || "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal title={isEdit ? "Edit Office Location" : "Add Office Location"} onClose={onClose} width={480}>
      <form onSubmit={handleSubmit} className="employee-form">
        <div className="field">
          <label htmlFor="ol-name">Name</label>
          <input id="ol-name" value={form.name} onChange={(e) => setField("name", e.target.value)} placeholder="Head Office" autoFocus />
          {errors.name && <span className="error-text">{errors.name}</span>}
        </div>

        <div className="field">
          <label htmlFor="ol-address">Address (optional)</label>
          <input id="ol-address" value={form.address} onChange={(e) => setField("address", e.target.value)} placeholder="Andheri, Mumbai" />
        </div>

        <div className="form-row">
          <div className="field">
            <label htmlFor="ol-lat">Latitude</label>
            <input id="ol-lat" value={form.latitude} onChange={(e) => setField("latitude", e.target.value)} placeholder="19.1197" inputMode="decimal" />
            {errors.latitude && <span className="error-text">{errors.latitude}</span>}
          </div>
          <div className="field">
            <label htmlFor="ol-lng">Longitude</label>
            <input id="ol-lng" value={form.longitude} onChange={(e) => setField("longitude", e.target.value)} placeholder="72.8468" inputMode="decimal" />
            {errors.longitude && <span className="error-text">{errors.longitude}</span>}
          </div>
        </div>

        <div className="form-row">
          <div className="field">
            <label htmlFor="ol-radius">Geofence radius (metres)</label>
            <input
              id="ol-radius"
              value={form.radiusMeters}
              onChange={(e) => setField("radiusMeters", e.target.value)}
              placeholder="200"
              inputMode="decimal"
            />
            {errors.radiusMeters && <span className="error-text">{errors.radiusMeters}</span>}
          </div>

          {isEdit && (
            <div className="field">
              <label htmlFor="ol-active">Status</label>
              <select id="ol-active" value={form.isActive ? "active" : "inactive"} onChange={(e) => setField("isActive", e.target.value === "active")}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          )}
        </div>

        <p className="text-muted" style={{ fontSize: 12 }}>
          Only active office locations are used to validate employee attendance. Tip: get a location's
          coordinates from Google Maps by right-clicking the spot on the map.
        </p>

        {formError && <p className="error-text">{formError}</p>}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button type="submit" className="btn" disabled={submitting}>
            {submitting ? "Saving..." : isEdit ? "Save changes" : "Add office location"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
