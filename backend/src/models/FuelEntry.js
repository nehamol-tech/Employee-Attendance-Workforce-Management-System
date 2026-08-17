const mongoose = require("mongoose");

const exceptionSchema = new mongoose.Schema(
  {
    code: { type: String, required: true },
    severity: { type: String, enum: ["low", "medium", "high"], required: true },
    message: { type: String, required: true },
  },
  { _id: false }
);

const fuelEntrySchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true },
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: "Vehicle", required: true },
    date: { type: String, required: true }, // YYYY-MM-DD, for grouping/reporting
    filledAt: { type: Date, required: true }, // exact moment, for bracket reconciliation against punches

    // Optional, not required -- an older mobile app build that doesn't send
    // these yet must keep working (see fuelController.createFuelEntry).
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },

    odometerReading: { type: Number, required: true },
    odometerPhotoUrl: { type: String, default: null },
    odometerSource: { type: String, enum: ["manual", "photo"], default: "photo" },
    ocrReading: { type: Number, default: null },

    litres: { type: Number, required: true },
    ratePerLitre: { type: Number, required: true },
    amount: { type: Number, required: true },

    billPhotoUrl: { type: String, default: null },
    billNumber: { type: String, default: null },

    exceptions: { type: [exceptionSchema], default: [] },
  },
  { timestamps: true }
);

module.exports = mongoose.model("FuelEntry", fuelEntrySchema);
