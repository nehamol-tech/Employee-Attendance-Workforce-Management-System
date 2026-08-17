const mongoose = require("mongoose");

const locationPingSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true },
    timestamp: { type: Date, required: true },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    accuracy: { type: Number, default: null },
    battery: { type: Number, default: null },
    source: { type: String, enum: ["ping", "punch-in", "punch-out"], default: "ping" },
  },
  { timestamps: true }
);

locationPingSchema.index({ employee: 1, timestamp: 1 });

module.exports = mongoose.model("LocationPing", locationPingSchema);
