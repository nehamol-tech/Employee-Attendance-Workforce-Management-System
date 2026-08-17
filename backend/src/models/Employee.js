const mongoose = require("mongoose");

const employeeSchema = new mongoose.Schema(
  {
    employeeCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    email: { type: String, trim: true, lowercase: true },

    // Profile extras -- all optional so existing employees/records created
    // before this field existed remain valid without a migration.
    photoUrl: { type: String, default: null },
    department: { type: String, trim: true, default: null },
    designation: { type: String, trim: true, default: null },
    emergencyContact: {
      name: { type: String, trim: true, default: null },
      phone: { type: String, trim: true, default: null },
      relationship: { type: String, trim: true, default: null },
    },

    pinHash: { type: String, required: true },

    // Bumped whenever this account's outstanding JWTs should be invalidated
    // (PIN reset, device reset) -- requireAuth rejects any token whose
    // embedded tokenVersion doesn't match the current value, giving the
    // system real session revocation without a refresh-token/session store.
    tokenVersion: { type: Number, default: 0 },

    // Brute-force lockout: incremented on each wrong-PIN attempt, reset on
    // success. Reaching LOCKOUT_THRESHOLD (see authController) sets
    // lockedUntil and login is refused until that time passes.
    failedLoginAttempts: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },

    // Self-service "forgot PIN" (see authController.forgotPin/resetPinWithToken).
    // Stores a hash of the emailed token, never the raw token itself -- same
    // reasoning as pinHash above. Cleared after a successful reset or once expired.
    resetPinTokenHash: { type: String, default: null },
    resetPinTokenExpires: { type: Date, default: null },

    role: { type: String, enum: ["admin", "employee"], default: "employee" },
    status: { type: String, enum: ["active", "inactive"], default: "active" },

    // Face recognition (see services/comprefaceService.js, controllers/faceController.js).
    // Once true, this employee's punch-in/out on the mobile app requires a
    // valid face-match token instead of accepting a plain manual selfie --
    // deliberately per-employee rather than a global switch, so rolling this
    // out doesn't lock anyone out of punching in until *they* personally
    // complete registration. employeeCode is what's used as the CompreFace
    // "subject" identifier.
    faceRegistered: { type: Boolean, default: false },
    faceRegisteredAt: { type: Date, default: null },

    joiningDate: { type: Date, default: Date.now },

    assignedVehicle: { type: mongoose.Schema.Types.ObjectId, ref: "Vehicle", default: null },

    // Weekly off days as JS day-of-week numbers: 0=Sun ... 6=Sat
    weeklyOffDays: { type: [Number], default: [0] },

    // Bound to exactly one device at a time. Set on first successful login
    // via employee code; subsequent logins from a different deviceId are rejected
    // until an admin clears it (handles phone replacement/loss).
    deviceId: { type: String, default: null },
    deviceBoundAt: { type: Date, default: null },
    deviceModel: { type: String, default: null },

    // Cached most-recent position, updated on every POST /api/location/update.
    // This is what powers the admin "where is everyone right now" live map --
    // reading one field per employee is far cheaper than scanning LocationPing
    // history for the latest row per employee on every map refresh. The full
    // route/trail for a day still comes from the LocationPing collection.
    lastLocation: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
      accuracy: { type: Number, default: null },
      battery: { type: Number, default: null },
      recordedAt: { type: Date, default: null },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Employee", employeeSchema);
