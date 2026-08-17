// Unit tests for classifyVerificationFailure -- the logic that decides WHY
// a punch-in/out face verification was rejected (see the "lighting" message
// investigation: faceController.js used to throw one generic message for
// two very different CompreFace outcomes). DB-free, no CompreFace needed --
// fabricated result objects shaped exactly like comprefaceService.recognizeFace()'s
// real return value.
//
// Run with: node scripts/testFaceVerificationPolicy.js
const path = require("path");
const { classifyVerificationFailure } = require(path.join(__dirname, "../src/services/faceVerificationPolicy"));

let failures = 0;
function assert(condition, message) {
  if (condition) {
    console.log(`  OK  ${message}`);
  } else {
    failures += 1;
    console.log(`  FAIL  ${message}`);
  }
}

console.log("=== A genuine match passes (no failure) ===\n");
{
  const result = { faceDetected: true, subject: "AADRIK-007", similarity: 0.93, matchesThreshold: true };
  assert(classifyVerificationFailure(result, "AADRIK-007") === null, "matching subject + above threshold -> null (passes)");
}

console.log("\n=== wrong-subject: CompreFace matched a DIFFERENT employee ===\n");
{
  const result = { faceDetected: true, subject: "AADRIK-002", similarity: 0.91, matchesThreshold: true };
  const failure = classifyVerificationFailure(result, "AADRIK-007");
  assert(failure?.reason === "wrong-subject", "a different employee's subject matched -> wrong-subject");
  assert(failure?.matchedSubject === "AADRIK-002", "reports which subject was actually matched (for FACE_DEBUG logging)");
}
{
  const result = { faceDetected: true, subject: null, similarity: null, matchesThreshold: false };
  const failure = classifyVerificationFailure(result, "AADRIK-007");
  assert(failure?.reason === "wrong-subject", "no subject matched at all is treated as wrong-subject, not below-threshold");
}

console.log("\n=== below-threshold: right person, score too low ===\n");
{
  const result = { faceDetected: true, subject: "AADRIK-007", similarity: 0.79, matchesThreshold: false };
  const failure = classifyVerificationFailure(result, "AADRIK-007");
  assert(failure?.reason === "below-threshold", "right subject but below threshold -> below-threshold");
  assert(failure?.similarity === 0.79, "reports the actual similarity score (for FACE_DEBUG logging)");
}

console.log("\n=== SECURITY: identity always wins over similarity score ===\n");
{
  // The exact scenario the "one employee cannot be verified as another"
  // requirement is about: a high score for the WRONG person must still fail.
  const result = { faceDetected: true, subject: "AADRIK-002", similarity: 0.99, matchesThreshold: true };
  const failure = classifyVerificationFailure(result, "AADRIK-007");
  assert(failure !== null, "SECURITY: a different employee's face, even at 99% similarity to THEM, is still rejected for this employee");
  assert(failure?.reason === "wrong-subject", "SECURITY: rejected specifically as an identity mismatch, not lumped in with below-threshold");
}

console.log(`\n${failures === 0 ? "All checks passed." : `${failures} check(s) FAILED.`}\n`);
process.exit(failures === 0 ? 0 : 1);
