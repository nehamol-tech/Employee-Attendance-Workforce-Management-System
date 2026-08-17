const mongoose = require("mongoose");

const punchSchema = new mongoose.Schema(
  {
    time: { type: Date, required: true },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    accuracy: { type: Number, default: null },
    photoUrl: { type: String, required: true },
    // Only present for employees using a company vehicle on that shift --
    // most employees don't, so this is optional rather than required.
    odometerReading: { type: Number, default: null },
    odometerPhotoUrl: { type: String, default: null },
    odometerSource: { type: String, enum: ["manual", "photo"], default: "photo" },
    ocrReading: { type: Number, default: null },

    // Geofence check result at the moment of this punch (see
    // services/geofenceService.js). null means no active OfficeLocation
    // existed to check against, not that the check failed -- a punch is
    // only ever rejected (never saved) when this is explicitly false.
    withinGeofence: { type: Boolean, default: null },
    distanceFromOfficeMeters: { type: Number, default: null },
    officeLocationId: { type: mongoose.Schema.Types.ObjectId, ref: "OfficeLocation", default: null },

    // Set only for face-registered employees (see Employee.faceRegistered) --
    // stays false/null for everyone still on the plain manual-selfie flow,
    // which is not a failure, just a different (older) punch method.
    faceVerified: { type: Boolean, default: false },
    faceSimilarity: { type: Number, default: null },
  },
  { _id: false }
);

const attendanceSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true },
    // Stored as YYYY-MM-DD in the company's local date, so one document per employee per day.
    date: { type: String, required: true },

    punchIn: { type: punchSchema, default: null },
    punchOut: { type: punchSchema, default: null },

    status: {
      type: String,
      enum: ["present", "absent", "half-day", "leave", "holiday", "week-off"],
      default: "absent",
    },

    // Raw punchOut.time - punchIn.time, before any break deduction.
    grossMinutes: { type: Number, default: 0 },
    // grossMinutes minus the unpaid break (only deducted when grossMinutes
    // crosses the break threshold) -- this is the "credited"/net figure the
    // report engine uses everywhere.
    workingMinutes: { type: Number, default: 0 },
    lateMinutes: { type: Number, default: 0 },
    permissionMinutes: { type: Number, default: 0 },

    notes: { type: String, default: "" },
  },
  { timestamps: true }
);

attendanceSchema.index({ employee: 1, date: 1 }, { unique: true });

module.exports = mongoose.model("Attendance", attendanceSchema);
