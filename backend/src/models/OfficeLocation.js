const mongoose = require("mongoose");

const officeLocationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    address: { type: String, trim: true, default: "" },
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    radiusMeters: { type: Number, required: true },
    // Only active offices are considered for attendance geofence checks
    // (see geofenceService.js) -- deactivating one is the "delete" for this
    // module, same pattern as Vehicle, since a referenced office shouldn't
    // vanish out from under historical attendance records that point to it.
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model("OfficeLocation", officeLocationSchema);
