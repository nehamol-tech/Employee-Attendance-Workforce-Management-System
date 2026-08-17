const { computeLateMinutes } = require("./attendanceService");

// Given an Attendance-like record (only `_id`, `date`, `punchIn.time`, and
// `lateMinutes` are actually read), decides whether its stored lateMinutes
// is stale under the CURRENT shift policy (see attendanceService.js --
// reused verbatim here, never reimplemented, so the backfill can never drift
// from the live calculation).
//
// Returns null when there's nothing to do:
//   - no punch-in at all (nothing to recompute from -- lateMinutes is
//     already at its schema default of 0 and correct)
//   - the stored value already matches what the current policy produces
//     (also makes re-running this idempotent: a record this function has
//     already corrected will plan as null the next time around)
//
// Otherwise returns the correction, with enough context to report on:
//   { _id, date, punchInTime, oldLateMinutes, newLateMinutes }
//
// Pure and DB-free on purpose -- reused by both the live backfill script
// (scripts/backfillLateMinutes.js) and its unit tests
// (scripts/testLateMinutesBackfill.js), so the exact decision logic that
// runs against production is what gets tested.
function planLateMinutesUpdate(record) {
  if (!record?.punchIn?.time) return null;

  const newLateMinutes = computeLateMinutes(record.date, record.punchIn.time);
  if (newLateMinutes === record.lateMinutes) return null;

  return {
    _id: record._id,
    date: record.date,
    punchInTime: record.punchIn.time,
    oldLateMinutes: record.lateMinutes,
    newLateMinutes,
  };
}

module.exports = { planLateMinutesUpdate };
