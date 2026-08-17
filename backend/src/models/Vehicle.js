const mongoose = require("mongoose");

const vehicleSchema = new mongoose.Schema(
  {
    vehicleNumber: { type: String, required: true, unique: true, uppercase: true, trim: true },
    model: { type: String, trim: true, default: null },
    type: { type: String, enum: ["car", "bike", "van", "truck", "other"], default: "other" },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", default: null },
    tankCapacityLitres: { type: Number, default: null },
    status: { type: String, enum: ["active", "inactive"], default: "active" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Vehicle", vehicleSchema);
