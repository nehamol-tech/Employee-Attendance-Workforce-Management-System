// One-off backfill: recalculates the stored `lateMinutes` on existing
// Attendance records so they reflect the CURRENT shift policy
// (SHIFT_START/LATE_GRACE_MINUTES in .env -- see attendanceService.js),
// instead of whatever policy was in effect at the moment each employee
// originally punched in.
//
// Collection: `attendances` (Mongoose model "Attendance", src/models/Attendance.js).
// Field touched: `lateMinutes` ONLY. Every other field on every document --
// punchIn, punchOut, grossMinutes, workingMinutes, status, notes, etc. -- is
// left completely untouched. Decision logic lives in
// src/services/lateMinutesBackfillService.js (planLateMinutesUpdate),
// unit-tested separately in scripts/testLateMinutesBackfill.js.
//
// SAFE BY DEFAULT: dry run unless you pass --apply. Dry run makes ZERO
// writes -- it only reads and reports what WOULD change.
//
// Cannot create duplicate records: every write is `updateOne` filtered by
// the document's own `_id` (plus a guard that its lateMinutes hasn't
// changed since it was read) -- there is no insert/upsert anywhere in this
// script, so it can only ever correct an existing document's lateMinutes,
// never create a new one.
//
// Idempotent: recomputes deterministically from each record's own stored
// punchIn.time and the current policy. Running it a second time (dry run or
// apply) finds nothing left to change.
//
// Usage:
//   node scripts/backfillLateMinutes.js                     # dry run (default) -- report only, NO writes
//   node scripts/backfillLateMinutes.js --apply              # actually correct the mismatched records
//   node scripts/backfillLateMinutes.js --apply --limit=50   # cap writes to the first 50 mismatches (staged rollout)
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });
const mongoose = require("mongoose");

const Attendance = require(path.join(__dirname, "../src/models/Attendance"));
const { planLateMinutesUpdate } = require(path.join(__dirname, "../src/services/lateMinutesBackfillService"));

const APPLY = process.argv.includes("--apply");
const limitArg = process.argv.find((a) => a.startsWith("--limit="));
const LIMIT = limitArg ? Number(limitArg.split("=")[1]) : null;
const BATCH_SIZE = 500;

async function main() {
  console.log(`Mode: ${APPLY ? "APPLY -- this WILL write to the database" : "DRY RUN -- read-only, no writes will be made"}`);
  console.log(`Current policy: SHIFT_START=${process.env.SHIFT_START || "10:00"} LATE_GRACE_MINUTES=${process.env.LATE_GRACE_MINUTES ?? "0"}`);
  if (LIMIT !== null) console.log(`Limit: at most ${LIMIT} record(s) will be updated`);

  await mongoose.connect(process.env.MONGODB_URI);
  console.log("Connected to MongoDB.\n");

  // Only records with an actual punch-in have a real check-in time to
  // recompute from -- everything else already sits at the schema default
  // (lateMinutes: 0) and there is nothing to correct.
  const cursor = Attendance.find({ "punchIn.time": { $ne: null } }).lean().cursor();

  let scanned = 0;
  let mismatched = 0;
  let queuedForWrite = 0;
  let updated = 0;
  const sample = [];
  let bulkOps = [];

  async function flush() {
    if (bulkOps.length === 0) return;
    if (APPLY) {
      const res = await Attendance.bulkWrite(bulkOps, { ordered: false });
      updated += res.modifiedCount || 0;
    }
    bulkOps = [];
  }

  for await (const doc of cursor) {
    scanned++;
    const plan = planLateMinutesUpdate(doc);
    if (!plan) continue;

    mismatched++;
    if (sample.length < 20) {
      sample.push({
        _id: String(plan._id),
        employee: String(doc.employee),
        date: plan.date,
        punchInTime: plan.punchInTime.toISOString(),
        oldLateMinutes: plan.oldLateMinutes,
        newLateMinutes: plan.newLateMinutes,
      });
    }

    if (LIMIT !== null && queuedForWrite >= LIMIT) continue;
    queuedForWrite++;

    bulkOps.push({
      updateOne: {
        // The lateMinutes guard protects against a concurrent write (e.g. a
        // live punch-in touching this exact record) happening between our
        // read and this update -- if it no longer matches what we read,
        // this op simply matches nothing rather than clobbering a newer value.
        filter: { _id: plan._id, lateMinutes: plan.oldLateMinutes },
        update: { $set: { lateMinutes: plan.newLateMinutes } },
      },
    });
    if (bulkOps.length >= BATCH_SIZE) await flush();
  }
  await flush();

  console.log(`Scanned:              ${scanned} attendance record(s) with a punch-in`);
  console.log(`Need correction:      ${mismatched}`);
  if (APPLY) {
    console.log(`Actually updated:     ${updated}${LIMIT !== null ? ` (capped at --limit=${LIMIT})` : ""}`);
  } else {
    console.log(`Would update:         ${queuedForWrite}${LIMIT !== null ? ` (capped at --limit=${LIMIT})` : ""} -- DRY RUN, no writes made`);
  }

  if (sample.length > 0) {
    console.log(`\nSample of affected records (up to 20 shown):`);
    console.table(sample);
  }

  if (!APPLY && mismatched > 0) {
    console.log(`\nTo apply this, re-run with --apply (optionally add --limit=N for a staged rollout).`);
  }

  await mongoose.disconnect();
  process.exit(0);
}

main().catch(async (err) => {
  console.error(err);
  try {
    await mongoose.disconnect();
  } catch {
    // already disconnected / never connected -- nothing to do
  }
  process.exit(1);
});
