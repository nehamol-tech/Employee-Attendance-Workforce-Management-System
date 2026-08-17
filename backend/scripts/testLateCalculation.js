// Verifies the official 10:00 AM working-start-time fix (see
// src/services/attendanceService.js#shiftBounds/computeLateMinutes).
//
// Runs the check TWICE, on purpose:
//   1. Before loading .env at all -- proves the hardcoded fallback default
//      inside attendanceService.js itself is 10:00 / 0 min grace (so a
//      deploy with no SHIFT_START/LATE_GRACE_MINUTES set still behaves
//      correctly, not silently reverting to the old 9:00/10-min-grace values).
//   2. After loading the real backend/.env -- proves the actual deployed
//      configuration also produces the correct numbers.
//
// Run with: node scripts/testLateCalculation.js
const path = require("path");

let failures = 0;
function assert(condition, message) {
  if (condition) {
    console.log(`  OK  ${message}`);
  } else {
    failures += 1;
    console.log(`  FAIL  ${message}`);
  }
}

function runChecks(label) {
  // Fresh require each time -- shiftBounds()/computeLateMinutes() read
  // process.env on every call (not cached at require time), but a fresh
  // require makes each phase of this script unambiguous about what it's
  // actually exercising.
  delete require.cache[require.resolve("../src/services/attendanceService")];
  const { computeLateMinutes, timeOnDate } = {
    ...require("../src/services/attendanceService"),
    timeOnDate: require("../src/utils/dateUtil").timeOnDate,
  };

  console.log(`\n=== ${label} ===\n`);
  const date = "2026-08-12";

  const cases = [
    ["10:00", 0],
    ["10:05", 5],
    ["10:19", 19],
    ["10:24", 24],
    // Regression checks against the OLD (wrong) behavior the user reported --
    // these three exact clock times previously showed 49/69/74 min late
    // (9:00 start + 10 min grace). They must NOT show those values anymore.
    ["09:59", 0], // before the new 10:00 start -- not late at all
    ["10:19", 19], // previously reported as "Late by 69 min"
    ["10:24", 24], // previously reported as "Late by 74 min"
  ];

  for (const [hhmm, expectedLateMinutes] of cases) {
    const punchInTime = timeOnDate(date, hhmm);
    const lateMinutes = computeLateMinutes(date, punchInTime);
    assert(
      lateMinutes === expectedLateMinutes,
      `${hhmm} -> ${lateMinutes} min late (expected ${expectedLateMinutes})`
    );
  }
}

// Phase 1: no .env loaded -- tests attendanceService.js's own hardcoded fallback.
delete process.env.SHIFT_START;
delete process.env.LATE_GRACE_MINUTES;
runChecks("Phase 1: hardcoded fallback default (no .env loaded)");

// Phase 2: load the real backend/.env -- tests the actual deployed config.
require("dotenv").config({ path: path.join(__dirname, "../.env"), quiet: true });
console.log(`\n(.env loaded: SHIFT_START=${process.env.SHIFT_START}, LATE_GRACE_MINUTES=${process.env.LATE_GRACE_MINUTES})`);
runChecks("Phase 2: real backend/.env configuration");

console.log(`\n${failures === 0 ? "All checks passed." : `${failures} check(s) FAILED.`}\n`);
process.exit(failures === 0 ? 0 : 1);
