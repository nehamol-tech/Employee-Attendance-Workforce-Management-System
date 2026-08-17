const mongoose = require("mongoose");

const lunchRecordSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true },
    // Stored as YYYY-MM-DD, same convention as Attendance.date -- one record per employee per day.
    date: { type: String, required: true },

    // Actual lunch-out/lunch-in times the admin recorded for this employee on
    // this day -- there is no fixed company-wide lunch window, so these vary
    // freely per employee per day (see attendanceSchema.punchIn/punchOut for
    // the analogous employee-driven punch times).
    lunchOut: { type: Date, default: null },
    lunchIn: { type: Date, default: null },
    // Minutes between lunchOut and lunchIn, recalculated on every create/update;
    // stays null until both times are known (e.g. only Lunch Out saved so far).
    durationMinutes: { type: Number, default: null },

    notes: { type: String, default: "" },

    // Which admin recorded/last touched this entry -- these are always
    // admin-authored, never employee-authored (see lunchRoutes.js).
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", default: null },
  },
  { timestamps: true }
);

lunchRecordSchema.index({ employee: 1, date: 1 }, { unique: true });

module.exports = mongoose.model("LunchRecord", lunchRecordSchema);
