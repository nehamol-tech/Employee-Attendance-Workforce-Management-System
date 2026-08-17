// Unit tests for the Daily Lunch Time Tracking feature -- duration
// calculation, time-ordering validation, schema shape/uniqueness, and
// admin-only route wiring. All exercised against real exported code (no
// mocks of the logic under test), and all DB-free by design: LunchRecord's
// mongoose model supports validateSync()/schema introspection without a
// connection, so "one record per employee per day" and required-field rules
// are verified the same way testEngine.js verifies the report engine --
// against fabricated data, no MongoDB required.
//
// Full create/update/retrieve round-trips against a real database are
// covered separately in scripts/testLunchIntegration.js (opt-in, connects to
// MONGODB_URI -- see the header comment there for why it isn't run here).
//
// Run with: node scripts/testLunchEngine.js
const path = require("path");
const mongoose = require("mongoose");

const { toLunchTime, isValidOrder, computeDuration } = require(path.join(__dirname, "../src/services/lunchService"));
const LunchRecord = require(path.join(__dirname, "../src/models/LunchRecord"));
const { requireAdmin } = require(path.join(__dirname, "../src/middleware/auth"));
const lunchRouter = require(path.join(__dirname, "../src/routes/lunchRoutes"));

let failures = 0;
function assert(condition, message) {
  if (condition) {
    console.log(`  OK  ${message}`);
  } else {
    failures += 1;
    console.log(`  FAIL  ${message}`);
  }
}

console.log("=== Lunch Time Tracking: duration calculation ===\n");

// The two worked examples from the spec: 11-Aug-2026, Employee A and B.
{
  const out = toLunchTime("2026-08-11", "13:05");
  const in_ = toLunchTime("2026-08-11", "13:40");
  assert(computeDuration(out, in_) === 35, "Employee A: 1:05 PM out, 1:40 PM in -> 35 min duration");
}
{
  const out = toLunchTime("2026-08-11", "13:30");
  const in_ = toLunchTime("2026-08-11", "14:10");
  assert(computeDuration(out, in_) === 40, "Employee B: 1:30 PM out, 2:10 PM in -> 40 min duration");
}

{
  const out = toLunchTime("2026-08-11", "13:05");
  assert(computeDuration(out, null) === null, "duration is null until Lunch In is also recorded (Lunch Out can be saved alone)");
  assert(computeDuration(null, null) === null, "duration is null with neither time recorded");

  const sameTime = toLunchTime("2026-08-11", "13:05");
  assert(computeDuration(out, sameTime) === 0, "equal Lunch Out/In times compute to a 0 min duration, not null");
}

// Different employees, different days -- nothing here should be a fixed
// company-wide window; the same "13:00" on two different dates must not
// collapse to the same instant.
{
  const day1 = toLunchTime("2026-08-11", "13:00");
  const day2 = toLunchTime("2026-08-12", "13:00");
  assert(day1.getTime() !== day2.getTime(), "the same clock time on two different dates yields two different instants");
}

console.log("\n=== Lunch Time Tracking: invalid lunch times ===\n");

{
  const out = toLunchTime("2026-08-11", "13:05");
  const in_ = toLunchTime("2026-08-11", "13:40");
  const earlyIn = toLunchTime("2026-08-11", "12:00");
  const sameTime = toLunchTime("2026-08-11", "13:05");

  assert(isValidOrder(out, in_) === true, "Lunch In after Lunch Out is a valid order");
  assert(isValidOrder(out, sameTime) === true, "Lunch In equal to Lunch Out is valid (0 min duration)");
  assert(isValidOrder(out, earlyIn) === false, "INVALID: Lunch In (12:00 PM) earlier than Lunch Out (1:05 PM) is rejected");
  assert(isValidOrder(out, null) === true, "Lunch Out alone, with no Lunch In yet, is valid -- can be saved before Lunch In");
  assert(isValidOrder(null, in_) === true, "Lunch In alone, with no Lunch Out recorded, is not rejected by the ordering rule");
  assert(isValidOrder(null, null) === true, "neither time recorded is valid (nothing to compare)");
}

console.log("\n=== Lunch Time Tracking: schema shape and one-record-per-day ===\n");

{
  const missing = new LunchRecord({});
  const err = missing.validateSync();
  assert(!!err?.errors?.employee, "LunchRecord requires an employee");
  assert(!!err?.errors?.date, "LunchRecord requires a date");
  assert(!!err?.errors?.createdBy, "LunchRecord requires createdBy -- entries are always admin-authored, never employee-authored");

  const valid = new LunchRecord({
    employee: new mongoose.Types.ObjectId(),
    date: "2026-08-11",
    createdBy: new mongoose.Types.ObjectId(),
  });
  assert(!valid.validateSync(), "a LunchRecord with just the required fields (no times yet) validates cleanly");
}

{
  const compound = LunchRecord.schema.indexes().find(([def]) => def.employee === 1 && def.date === 1);
  assert(!!compound, "LunchRecord declares a compound index on {employee, date}");
  assert(compound?.[1]?.unique === true, "RULE: that {employee, date} index is unique -- enforces one lunch record per employee per day");
}

console.log("\n=== Lunch Time Tracking: admin authorization ===\n");

{
  let errOut;
  requireAdmin({ employee: { role: "employee" } }, {}, (err) => { errOut = err; });
  assert(errOut && errOut.statusCode === 403, "requireAdmin rejects a normal employee with 403 (employees cannot modify lunch records)");

  errOut = "not-called";
  requireAdmin({ employee: { role: "admin" } }, {}, (err) => { errOut = err; });
  assert(errOut === undefined, "requireAdmin lets an admin through with no error");

  errOut = "not-called";
  requireAdmin({ employee: null }, {}, (err) => { errOut = err; });
  assert(errOut && errOut.statusCode === 403, "requireAdmin rejects an unauthenticated request (no req.employee) with 403");
}

{
  // Every layer lunchRoutes.js mounts via router.use(...) applies to every
  // route on the router -- confirming requireAuth+requireAdmin sit there
  // (not sprinkled per-route, where one route could be missed) is what
  // actually guarantees "employees cannot modify records" for the whole file.
  const globalMiddlewareNames = lunchRouter.stack.filter((l) => !l.route).map((l) => l.name);
  assert(globalMiddlewareNames.includes("requireAuth"), "lunch routes are gated behind requireAuth (must be logged in)");
  assert(globalMiddlewareNames.includes("requireAdmin"), "lunch routes are gated behind requireAdmin (admin-only, per spec)");

  const routes = lunchRouter.stack.filter((l) => l.route).map((l) => ({ path: l.route.path, methods: Object.keys(l.route.methods) }));
  assert(routes.some((r) => r.path === "/" && r.methods.includes("post")), "POST /api/lunch (create) is registered");
  assert(routes.some((r) => r.path === "/" && r.methods.includes("get")), "GET /api/lunch (retrieve by date/employee) is registered");
  assert(routes.some((r) => r.path === "/:id" && r.methods.includes("patch")), "PATCH /api/lunch/:id (update) is registered");
}

console.log(`\n${failures === 0 ? "All checks passed." : `${failures} check(s) FAILED.`}\n`);
process.exit(failures === 0 ? 0 : 1);
