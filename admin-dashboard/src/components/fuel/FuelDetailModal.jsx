import Modal from "../Modal";
import { assetUrl } from "../../api/client";
import { fuelStatusLabel, fuelStatusBadgeClass, severityBadgeClass } from "../../utils/fuelStatus";

function formatDate(dateStr) {
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function formatDateTime(iso) {
  if (!iso) return "--";
  return new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

// `vehicle` here is the fuller record from Vehicle Management's api (model,
// tank capacity), not just the {vehicleNumber, type} the fuel entry itself
// carries -- passed in separately since the entry's populate() only selects
// those two fields.
export default function FuelDetailModal({ entry, vehicle, onClose }) {
  return (
    <Modal title="Fuel entry detail" onClose={onClose} width={640}>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontWeight: 700, fontSize: 15, color: "var(--text-h)" }}>
          {entry.employee?.name} <span className="text-muted" style={{ fontWeight: 500 }}>({entry.employee?.employeeCode})</span>
        </div>
        <div className="text-muted">
          {entry.vehicle?.vehicleNumber}
          {vehicle?.model ? ` · ${vehicle.model}` : ""} · {entry.vehicle?.type}
          {vehicle?.tankCapacityLitres ? ` · ${vehicle.tankCapacityLitres} L tank` : ""}
        </div>
        <div className="text-muted">{formatDate(entry.date)}</div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="card" style={{ padding: 14 }}>
          <h3 style={{ marginBottom: 8 }}>Fill details</h3>
          <dl className="detail-grid">
            <dt>Filled at</dt>
            <dd>{formatDateTime(entry.filledAt)}</dd>

            <dt>Status</dt>
            <dd>
              <span className={`badge ${fuelStatusBadgeClass(entry.exceptions)}`}>{fuelStatusLabel(entry.exceptions)}</span>
            </dd>

            <dt>Quantity</dt>
            <dd>{entry.litres} L</dd>

            <dt>Rate</dt>
            <dd>₹{entry.ratePerLitre} / L</dd>

            <dt>Amount</dt>
            <dd>₹{entry.amount}</dd>

            <dt>Odometer</dt>
            <dd>
              {entry.odometerReading.toLocaleString()} km
              <span className="text-muted"> ({entry.odometerSource === "manual" ? "entered manually" : "from photo"})</span>
              {entry.ocrReading != null && (
                <div className="text-muted" style={{ fontSize: 12 }}>OCR read: {entry.ocrReading.toLocaleString()} km</div>
              )}
            </dd>

            <dt>Bill number</dt>
            <dd>{entry.billNumber || <span className="text-muted">Not recorded</span>}</dd>

            <dt>Fuel station</dt>
            <dd className="text-muted">Not recorded (not tracked by the fuel entry flow)</dd>

            <dt>GPS location</dt>
            <dd>
              {entry.lat != null && entry.lng != null ? (
                <>
                  {entry.lat.toFixed(5)}, {entry.lng.toFixed(5)}
                  <br />
                  <a href={`https://www.google.com/maps?q=${entry.lat},${entry.lng}`} target="_blank" rel="noopener noreferrer">
                    Open in Maps
                  </a>
                </>
              ) : (
                <span className="text-muted">Not recorded for this entry</span>
              )}
            </dd>

            <dt>Notes</dt>
            <dd className="text-muted">None recorded</dd>
          </dl>
        </div>

        <div className="card" style={{ padding: 14 }}>
          <h3 style={{ marginBottom: 8 }}>Photos</h3>
          {entry.billPhotoUrl || entry.odometerPhotoUrl ? (
            <div className="photo-row">
              {entry.billPhotoUrl && (
                <a href={assetUrl(entry.billPhotoUrl)} target="_blank" rel="noopener noreferrer">
                  <img src={assetUrl(entry.billPhotoUrl)} alt="Receipt" className="detail-photo" />
                  <span className="photo-caption">Receipt</span>
                </a>
              )}
              {entry.odometerPhotoUrl && (
                <a href={assetUrl(entry.odometerPhotoUrl)} target="_blank" rel="noopener noreferrer">
                  <img src={assetUrl(entry.odometerPhotoUrl)} alt="Odometer" className="detail-photo" />
                  <span className="photo-caption">Odometer</span>
                </a>
              )}
            </div>
          ) : (
            <p className="text-muted">No photos uploaded for this entry.</p>
          )}
        </div>

        <div className="card" style={{ padding: 14 }}>
          <h3 style={{ marginBottom: 8 }}>Exceptions</h3>
          {entry.exceptions && entry.exceptions.length > 0 ? (
            <ul style={{ margin: 0, paddingLeft: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
              {entry.exceptions.map((ex, i) => (
                <li key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                  <span className={`badge ${severityBadgeClass(ex.severity)}`} style={{ flexShrink: 0 }}>
                    {ex.severity}
                  </span>
                  <span>{ex.message}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">No issues detected.</p>
          )}
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
