// DB-free unit tests for the lateMinutes backfill's decision logic
// (planLateMinutesUpdate) -- exercises the exact function the live backfill
// script (scripts/backfillLateMinutes.js) uses to decide what to change,
// against fabricated records, no MongoDB required. Uses the exact three
// values from the user's reported screenshot as the primary cases.
//
// Run with: node scripts/testLateMinutesBackfill.js
process.env.SHIFT_START = "10:00";
process.env.LATE_GRACE_MINUTES = "0";

const path = require("path");
const { planLateMinutesUpdate } = require(path.join(__dirname, "../src/services/lateMinutesBackfillService"));
const { timeOnDate } = require(path.join(__dirname, "../src/utils/dateUtil"));

let failures = 0;
function assert(condition, message) {
  if (condition) {
    console.log(`  OK  ${message}`);
  } else {
    failures += 1;
    console.log(`  FAIL  ${message}`);
  }
}

const DATE = "2026-08-11";

console.log("=== Backfill plan: the exact records from the reported screenshot ===\n");

{
  // Stale lateMinutes computed under the OLD 09:00 + 10-min-grace policy.
  const record = { _id: "r1", date: DATE, punchIn: { time: timeOnDate(DATE, "10:24") }, lateMinutes: 74 };
  const plan = planLateMinutesUpdate(record);
  assert(!!plan, "10:24 punch-in with stale lateMinutes=74 is flagged for correction");
  assert(plan?.oldLateMinutes === 74, "plan records the old (wrong) value as 74");
  assert(plan?.newLateMinutes === 24, "10:24 -> corrected to 24 min late under the new policy");
}

{
  const record = { _id: "r2", date: DATE, punchIn: { time: timeOnDate(DATE, "09:59") }, lateMinutes: 49 };
  const plan = planLateMinutesUpdate(record);
  assert(!!plan, "09:59 punch-in with stale lateMinutes=49 is flagged for correction");
  assert(plan?.newLateMinutes === 0, "09:59 -> corrected to 0 min late (before the new 10:00 start)");
}

{
  const record = { _id: "r3", date: DATE, punchIn: { time: timeOnDate(DATE, "10:19") }, lateMinutes: 69 };
  const plan = planLateMinutesUpdate(record);
  assert(!!plan, "10:19 punch-in with stale lateMinutes=69 is flagged for correction");
  assert(plan?.newLateMinutes === 19, "10:19 -> corrected to 19 min late under the new policy");
}

console.log("\n=== Safety: records that must NOT be touched ===\n");

{
  // Requirement: "Do NOT blindly update every attendance record" -- a
  // record already correct under the new policy must be left alone.
  const record = { _id: "r4", date: DATE, punchIn: { time: timeOnDate(DATE, "10:05") }, lateMinutes: 5 };
  const plan = planLateMinutesUpdate(record);
  assert(plan === null, "a record already correct under the new policy (10:05 -> 5) is left alone (plan is null)");
}

{
  // A day with no punch-in (absent, on leave, holiday, week-off) has
  // nothing to recompute from and must be skipped entirely, not zeroed out
  // or otherwise touched.
  const record = { _id: "r5", date: DATE, punchIn: null, lateMinutes: 0 };
  const plan = planLateMinutesUpdate(record);
  assert(plan === null, "a record with no punch-in at all is skipped entirely");
}

{
  const record = { _id: "r6", date: DATE, punchIn: undefined, lateMinutes: 0 };
  const plan = planLateMinutesUpdate(record);
  assert(plan === null, "a record with an undefined punchIn (defensive case) is skipped entirely");
}

console.log("\n=== Idempotency: running the backfill twice must be a no-op the second time ===\n");

{
  // Feed the CORRECTED output from the first case back in -- simulates
  // running the backfill a second time against a record it already fixed.
  const alreadyCorrected = { _id: "r1", date: DATE, punchIn: { time: timeOnDate(DATE, "10:24") }, lateMinutes: 24 };
  const plan = planLateMinutesUpdate(alreadyCorrected);
  assert(plan === null, "IDEMPOTENCY: re-running against an already-corrected record produces no further change");
}

console.log("\n=== Only lateMinutes is ever part of the plan (other fields untouched) ===\n");

{
  // Requirement: "Preserve all other attendance fields." The plan object
  // itself carries no other Attendance field (punchOut, grossMinutes,
  // workingMinutes, status, notes) that the script could accidentally write.
  const record = {
    _id: "r7",
    date: DATE,
    punchIn: { time: timeOnDate(DATE, "10:24") },
    punchOut: { time: timeOnDate(DATE, "18:00") },
    grossMinutes: 456,
    workingMinutes: 396,
    status: "present",
    notes: "left early for a client visit",
    lateMinutes: 74,
  };
  const plan = planLateMinutesUpdate(record);
  const planKeys = Object.keys(plan).sort();
  assert(
    planKeys.every((k) => ["_id", "date", "punchInTime", "oldLateMinutes", "newLateMinutes"].includes(k)),
    "the correction plan only ever carries lateMinutes-related fields -- nothing that could leak into an unrelated field update"
  );
}

console.log(`\n${failures === 0 ? "All checks passed." : `${failures} check(s) FAILED.`}\n`);
process.exit(failures === 0 ? 0 : 1);
