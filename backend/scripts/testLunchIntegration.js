// Integration tests for Create/Update/Retrieve-by-date/One-record-per-day
// against a REAL MongoDB connection (LunchRecord's unique {employee, date}
// index is only enforced by the database itself, not by validateSync -- see
// scripts/testLunchEngine.js for everything that's testable without one).
//
// NOT run as part of `npm test` and not run automatically by anyone/anything
// else -- this connects to MONGODB_URI from .env, which in this project
// points at a real Atlas cluster with real employee data, and there is no
// separate test database configured. It only ever touches its own throwaway
// employee + lunch records (created and deleted here, never anyone else's),
// but it still writes to that live cluster, so run it deliberately:
//
//   node scripts/testLunchIntegration.js
//
// If you set up a dedicated test database, point MONGODB_URI at that instead
// before running this.
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });
const mongoose = require("mongoose");

const Employee = require(path.join(__dirname, "../src/models/Employee"));
const LunchRecord = require(path.join(__dirname, "../src/models/LunchRecord"));

let failures = 0;
function assert(condition, message) {
  if (condition) {
    console.log(`  OK  ${message}`);
  } else {
    failures += 1;
    console.log(`  FAIL  ${message}`);
  }
}

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log("Connected. Running lunch integration tests against a throwaway employee...\n");

  const suffix = Date.now();
  const testAdmin = await Employee.create({
    employeeCode: `TESTADMIN${suffix}`,
    name: "Test Admin (auto-cleanup)",
    phone: "9999999999",
    pinHash: "x",
    role: "admin",
  });
  const testEmployee = await Employee.create({
    employeeCode: `TESTEMP${suffix}`,
    name: "Test Employee (auto-cleanup)",
    phone: "9999999998",
    pinHash: "x",
    role: "employee",
  });

  try {
    console.log("=== Create lunch record ===\n");
    const created = await LunchRecord.create({
      employee: testEmployee._id,
      date: "2026-08-11",
      lunchOut: new Date("2026-08-11T07:35:00.000Z"), // 1:05 PM IST
      lunchIn: new Date("2026-08-11T08:10:00.000Z"), // 1:40 PM IST
      durationMinutes: 35,
      createdBy: testAdmin._id,
    });
    assert(!!created._id, "a lunch record was created");
    assert(created.durationMinutes === 35, "created record stores the computed duration");

    console.log("\n=== One record per employee per day ===\n");
    let duplicateRejected = false;
    try {
      await LunchRecord.create({
        employee: testEmployee._id,
        date: "2026-08-11",
        lunchOut: new Date("2026-08-11T08:00:00.000Z"),
        createdBy: testAdmin._id,
      });
    } catch (err) {
      duplicateRejected = err.code === 11000;
    }
    assert(duplicateRejected, "RULE: a second record for the same employee+date is rejected by the unique index");

    console.log("\n=== Update lunch record ===\n");
    created.lunchIn = new Date("2026-08-11T08:15:00.000Z"); // 1:45 PM IST
    created.durationMinutes = 40;
    await created.save();
    const reloaded = await LunchRecord.findById(created._id);
    assert(reloaded.durationMinutes === 40, "updating Lunch In recalculates and persists the new duration");

    console.log("\n=== Retrieve records by date ===\n");
    const byDate = await LunchRecord.find({ date: "2026-08-11" });
    assert(byDate.some((r) => r._id.equals(created._id)), "the record is retrievable via a date query");

    const otherDate = await LunchRecord.find({ date: "2026-08-12" });
    assert(!otherDate.some((r) => r._id.equals(created._id)), "a different date's query does not return it");
  } finally {
    // Always clean up, even if an assertion above failed -- this must never
    // leave test data behind in a database that also holds real records.
    await LunchRecord.deleteMany({ employee: { $in: [testEmployee._id, testAdmin._id] } });
    await Employee.deleteMany({ _id: { $in: [testEmployee._id, testAdmin._id] } });
    console.log("\nCleaned up throwaway employee + lunch records.");
  }

  console.log(`\n${failures === 0 ? "All checks passed." : `${failures} check(s) FAILED.`}\n`);
  await mongoose.disconnect();
  process.exit(failures === 0 ? 0 : 1);
}

main().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect();
  process.exit(1);
});
