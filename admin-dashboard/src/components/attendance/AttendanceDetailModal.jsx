import Modal from "../Modal";
import { assetUrl } from "../../api/client";
import { BUCKET_LABELS, bucketBadgeClass } from "../../utils/attendanceStatus";

const BUCKET_EXPLANATION = {
  absent: "No punch was recorded and the day isn't covered by leave, a holiday, or a weekly off.",
  "paid-leave": "Covered by an approved paid leave request.",
  "unpaid-leave": "Covered by an approved unpaid leave request.",
  holiday: "Marked as a company holiday.",
  "week-off": "One of this employee's scheduled weekly off days.",
  future: "This date hasn't happened yet.",
};

function formatDateLabel(dateStr) {
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function formatTime(iso) {
  if (!iso) return "--";
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function formatMinutes(mins) {
  if (mins == null) return "--";
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return `${h}h ${m}m`;
}

function PunchSection({ title, punch }) {
  if (!punch) {
    return (
      <div className="card" style={{ padding: 14 }}>
        <h3 style={{ marginBottom: 8 }}>{title}</h3>
        <p className="text-muted">Not recorded yet.</p>
      </div>
    );
  }

  const mapsUrl = `https://www.google.com/maps?q=${punch.lat},${punch.lng}`;

  return (
    <div className="card" style={{ padding: 14 }}>
      <h3 style={{ marginBottom: 8 }}>{title}</h3>
      <dl className="detail-grid">
        <dt>Time</dt>
        <dd>{formatTime(punch.time)}</dd>

        <dt>GPS location</dt>
        <dd>
          {punch.lat.toFixed(5)}, {punch.lng.toFixed(5)}
          {punch.accuracy != null && <span className="text-muted"> (±{Math.round(punch.accuracy)}m)</span>}
          <br />
          <a href={mapsUrl} target="_blank" rel="noopener noreferrer">
            Open in Maps
          </a>
        </dd>

        <dt>Geofence</dt>
        <dd>
          {punch.withinGeofence === null ? (
            <span className="text-muted">Not checked (no office location configured)</span>
          ) : (
            <>
              <span className={`badge ${punch.withinGeofence ? "badge-live" : "badge-danger"}`}>
                {punch.withinGeofence ? "Within range" : "Outside range"}
              </span>
              {punch.distanceFromOfficeMeters != null && (
                <span className="text-muted"> ({punch.distanceFromOfficeMeters}m from nearest office)</span>
              )}
            </>
          )}
        </dd>

        <dt>Odometer</dt>
        <dd>
          {punch.odometerReading != null ? (
            <>
              {punch.odometerReading.toLocaleString()} km
              <span className="text-muted"> ({punch.odometerSource === "manual" ? "entered manually" : "from photo"})</span>
            </>
          ) : (
            <span className="text-muted">Not recorded</span>
          )}
        </dd>
      </dl>

      <div className="photo-row">
        {punch.photoUrl && (
          <a href={assetUrl(punch.photoUrl)} target="_blank" rel="noopener noreferrer">
            <img src={assetUrl(punch.photoUrl)} alt={`${title} selfie`} className="detail-photo" />
            <span className="photo-caption">Selfie</span>
          </a>
        )}
        {punch.odometerPhotoUrl && (
          <a href={assetUrl(punch.odometerPhotoUrl)} target="_blank" rel="noopener noreferrer">
            <img src={assetUrl(punch.odometerPhotoUrl)} alt={`${title} odometer`} className="detail-photo" />
            <span className="photo-caption">Odometer</span>
          </a>
        )}
      </div>
    </div>
  );
}

export default function AttendanceDetailModal({ employee, date, record, bucket, onClose }) {
  return (
    <Modal title="Attendance detail" onClose={onClose} width={640}>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontWeight: 700, fontSize: 15, color: "var(--text-h)" }}>
          {employee.name} <span className="text-muted" style={{ fontWeight: 500 }}>({employee.employeeCode})</span>
        </div>
        <div className="text-muted">{formatDateLabel(date)}</div>
        {employee.assignedVehicle && (
          <div className="text-muted" style={{ fontSize: 13, marginTop: 2 }}>
            Currently assigned vehicle: {employee.assignedVehicle.vehicleNumber} ({employee.assignedVehicle.type})
          </div>
        )}
      </div>

      {record ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="card" style={{ padding: 14 }}>
            <dl className="detail-grid">
              <dt>Status</dt>
              <dd>
                <span className={`badge ${bucketBadgeClass(record.status)}`}>
                  {BUCKET_LABELS[record.status] || record.status}
                </span>
                {record.lateMinutes > 0 && (
                  <span className="badge badge-danger" style={{ marginLeft: 6 }}>
                    Late by {record.lateMinutes} min
                  </span>
                )}
              </dd>
              <dt>Working hours</dt>
              <dd>{record.punchOut ? `${formatMinutes(record.workingMinutes)} (credited)` : "In progress"}</dd>
            </dl>
          </div>

          <PunchSection title="Check-in" punch={record.punchIn} />
          <PunchSection title="Check-out" punch={record.punchOut} />
        </div>
      ) : (
        <div className="card" style={{ padding: 14 }}>
          <div style={{ marginBottom: 6 }}>
            <span className={`badge ${bucketBadgeClass(bucket)}`}>{BUCKET_LABELS[bucket] || "No record"}</span>
          </div>
          <p className="text-muted">{BUCKET_EXPLANATION[bucket] || "No attendance record exists for this employee on this date."}</p>
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
