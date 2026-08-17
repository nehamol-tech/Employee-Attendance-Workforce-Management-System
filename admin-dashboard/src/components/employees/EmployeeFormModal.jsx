import { useEffect, useRef, useState } from "react";
import Modal from "../Modal";
import { createEmployee, updateEmployee } from "../../api/employees";
import { assetUrl } from "../../api/client";

const WEEKDAYS = [
  { value: 1, label: "M" },
  { value: 2, label: "T" },
  { value: 3, label: "W" },
  { value: 4, label: "T" },
  { value: 5, label: "F" },
  { value: 6, label: "S" },
  { value: 0, label: "S" },
];

const PHONE_RE = /^\+?[0-9]{7,15}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(form) {
  const errors = {};
  if (!form.name.trim()) errors.name = "Name is required";
  if (!form.phone.trim()) {
    errors.phone = "Phone is required";
  } else if (!PHONE_RE.test(form.phone.trim())) {
    errors.phone = "Enter a valid phone number (7-15 digits)";
  }
  if (form.email.trim() && !EMAIL_RE.test(form.email.trim())) {
    errors.email = "Enter a valid email address";
  }
  return errors;
}

// Handles both "Add Employee" and "Edit Employee" -- same fields, the create
// path additionally surfaces the one-time employeeCode+PIN the backend
// generates, which the caller displays via CredentialsModal.
export default function EmployeeFormModal({ mode, employee, vehicles, employees, onClose, onCreated, onUpdated }) {
  const isEdit = mode === "edit";
  const currentVehicleId = employee?.assignedVehicle?._id || employee?.assignedVehicle || null;

  // Nothing in the backend stops two employees from sharing a vehicle
  // (Vehicle.assignedTo is a separate, unused field -- Employee.assignedVehicle
  // is what everything else reads), so the guard lives here: a vehicle another
  // active employee already holds, or an inactive vehicle, is excluded from
  // the dropdown -- except the one already assigned to *this* employee, which
  // always stays visible so the form doesn't appear to silently drop it.
  const takenVehicleIds = new Set(
    (employees || [])
      .filter((e) => e.status === "active" && e._id !== employee?._id && e.assignedVehicle)
      .map((e) => e.assignedVehicle._id || e.assignedVehicle)
  );
  const assignableVehicles = vehicles.filter(
    (v) => v._id === currentVehicleId || (v.status === "active" && !takenVehicleIds.has(v._id))
  );

  const [form, setForm] = useState({
    name: employee?.name || "",
    phone: employee?.phone || "",
    email: employee?.email || "",
    assignedVehicle: employee?.assignedVehicle?._id || employee?.assignedVehicle || "",
    weeklyOffDays: employee?.weeklyOffDays ?? [0],
    status: employee?.status || "active",
    department: employee?.department || "",
    designation: employee?.designation || "",
    emergencyContactName: employee?.emergencyContact?.name || "",
    emergencyContactPhone: employee?.emergencyContact?.phone || "",
    emergencyContactRelationship: employee?.emergencyContact?.relationship || "",
  });
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(employee?.photoUrl ? assetUrl(employee.photoUrl) : null);
  const objectUrlRef = useRef(null);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);

  // Revoke any blob: preview URL on unmount so it doesn't leak.
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  function handlePhotoChange(e) {
    const file = e.target.files?.[0] || null;
    setPhotoFile(file);
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    if (file) {
      const url = URL.createObjectURL(file);
      objectUrlRef.current = url;
      setPhotoPreview(url);
    } else {
      objectUrlRef.current = null;
      setPhotoPreview(employee?.photoUrl ? assetUrl(employee.photoUrl) : null);
    }
  }

  function setField(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  function toggleWeekday(value) {
    setForm((f) => {
      const has = f.weeklyOffDays.includes(value);
      return { ...f, weeklyOffDays: has ? f.weeklyOffDays.filter((d) => d !== value) : [...f.weeklyOffDays, value].sort() };
    });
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
        phone: form.phone.trim(),
        email: form.email.trim() || undefined,
        assignedVehicle: form.assignedVehicle || null,
        weeklyOffDays: form.weeklyOffDays,
        department: form.department.trim() || null,
        designation: form.designation.trim() || null,
        emergencyContact: {
          name: form.emergencyContactName.trim() || null,
          phone: form.emergencyContactPhone.trim() || null,
          relationship: form.emergencyContactRelationship.trim() || null,
        },
        photo: photoFile || undefined,
      };

      if (isEdit) {
        const updated = await updateEmployee(employee._id, { ...payload, status: form.status });
        onUpdated(updated);
      } else {
        const result = await createEmployee(payload);
        onCreated(result);
      }
    } catch (err) {
      setFormError(err.response?.data?.message || err.message || "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal title={isEdit ? "Edit Employee" : "Add Employee"} onClose={onClose} width={520}>
      <form onSubmit={handleSubmit} className="employee-form">
        {isEdit && (
          <div className="field">
            <label>Employee code</label>
            <input value={employee.employeeCode} disabled />
          </div>
        )}

        <div className="field">
          <label htmlFor="ef-photo">Photo (optional)</label>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            {photoPreview && (
              <img
                src={photoPreview}
                alt="Employee preview"
                style={{ width: 56, height: 56, borderRadius: 8, objectFit: "cover", border: "1px solid var(--border)" }}
              />
            )}
            <input id="ef-photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhotoChange} />
          </div>
        </div>

        <div className="field">
          <label htmlFor="ef-name">Name</label>
          <input id="ef-name" value={form.name} onChange={(e) => setField("name", e.target.value)} autoFocus />
          {errors.name && <span className="error-text">{errors.name}</span>}
        </div>

        <div className="form-row">
          <div className="field">
            <label htmlFor="ef-phone">Phone</label>
            <input id="ef-phone" value={form.phone} onChange={(e) => setField("phone", e.target.value)} placeholder="9000000001" />
            {errors.phone && <span className="error-text">{errors.phone}</span>}
          </div>
          <div className="field">
            <label htmlFor="ef-email">Email (optional)</label>
            <input id="ef-email" value={form.email} onChange={(e) => setField("email", e.target.value)} placeholder="name@example.com" />
            {errors.email && <span className="error-text">{errors.email}</span>}
          </div>
        </div>

        <div className="form-row">
          <div className="field">
            <label htmlFor="ef-vehicle">Assigned vehicle</label>
            <select id="ef-vehicle" value={form.assignedVehicle} onChange={(e) => setField("assignedVehicle", e.target.value)}>
              <option value="">Unassigned</option>
              {assignableVehicles.map((v) => (
                <option key={v._id} value={v._id}>
                  {v.vehicleNumber} ({v.type})
                  {v._id === currentVehicleId && v.status === "inactive" ? " -- inactive" : ""}
                </option>
              ))}
            </select>
            <span className="text-muted" style={{ fontSize: 11 }}>
              Vehicles already assigned to another active employee, or deactivated, aren't listed here.
            </span>
          </div>

          {isEdit && (
            <div className="field">
              <label htmlFor="ef-status">Status</label>
              <select id="ef-status" value={form.status} onChange={(e) => setField("status", e.target.value)}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          )}
        </div>

        <div className="form-row">
          <div className="field">
            <label htmlFor="ef-department">Department (optional)</label>
            <input id="ef-department" value={form.department} onChange={(e) => setField("department", e.target.value)} placeholder="Logistics" />
          </div>
          <div className="field">
            <label htmlFor="ef-designation">Designation (optional)</label>
            <input
              id="ef-designation"
              value={form.designation}
              onChange={(e) => setField("designation", e.target.value)}
              placeholder="Delivery Executive"
            />
          </div>
        </div>

        <div className="field">
          <label>Emergency contact (optional)</label>
          <div className="form-row">
            <div className="field">
              <input
                aria-label="Emergency contact name"
                value={form.emergencyContactName}
                onChange={(e) => setField("emergencyContactName", e.target.value)}
                placeholder="Contact name"
              />
            </div>
            <div className="field">
              <input
                aria-label="Emergency contact phone"
                value={form.emergencyContactPhone}
                onChange={(e) => setField("emergencyContactPhone", e.target.value)}
                placeholder="Contact phone"
              />
            </div>
            <div className="field">
              <input
                aria-label="Emergency contact relationship"
                value={form.emergencyContactRelationship}
                onChange={(e) => setField("emergencyContactRelationship", e.target.value)}
                placeholder="Relationship"
              />
            </div>
          </div>
        </div>

        <div className="field">
          <label>Weekly off days</label>
          <div className="weekday-picker">
            {WEEKDAYS.map((d) => (
              <button
                key={d.value}
                type="button"
                className={"weekday-btn" + (form.weeklyOffDays.includes(d.value) ? " active" : "")}
                onClick={() => toggleWeekday(d.value)}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        {formError && <p className="error-text">{formError}</p>}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button type="submit" className="btn" disabled={submitting}>
            {submitting ? "Saving..." : isEdit ? "Save changes" : "Add employee"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
