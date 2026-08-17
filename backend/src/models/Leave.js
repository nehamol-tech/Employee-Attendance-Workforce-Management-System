const mongoose = require("mongoose");

const leaveSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true },
    type: { type: String, enum: ["leave", "permission"], required: true },

    // type = "leave": whole-day range
    leaveCategory: { type: String, enum: ["paid", "unpaid", "sick", "casual"], default: "paid" },
    fromDate: { type: String, default: null }, // YYYY-MM-DD
    toDate: { type: String, default: null }, // YYYY-MM-DD

    // type = "permission": same-day short absence
    date: { type: String, default: null }, // YYYY-MM-DD
    fromTime: { type: String, default: null }, // HH:mm
    toTime: { type: String, default: null }, // HH:mm

    reason: { type: String, required: true },

    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", default: null },
    reviewedAt: { type: Date, default: null },
    reviewNote: { type: String, default: "" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Leave", leaveSchema);
