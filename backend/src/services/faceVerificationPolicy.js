// Classifies WHY a comprefaceService.recognizeFace() result did not clear
// verification for a given employee -- never changes WHETHER it passes,
// only sorts out why it didn't, so the API/logs can say something more
// useful than one generic "try better lighting" for two very different
// failure modes:
//
//   - wrong-subject: CompreFace's best match was a DIFFERENT employee's
//     registered face (or no match at all). Not a lighting/quality issue --
//     an identity mismatch. SECURITY: this must always be treated as a
//     failure, regardless of how high that similarity score is -- a high
//     score for the wrong person is still the wrong person.
//   - below-threshold: CompreFace matched the RIGHT employee, but the
//     confidence score didn't clear COMPREFACE_SIMILARITY_THRESHOLD. This
//     is the one actually plausibly related to lighting/angle/quality, or a
//     marginal reference registration.
//
// Returns null when there's no failure at all (subject matches AND clears
// the threshold).
function classifyVerificationFailure(result, employeeCode) {
  if (result.subject !== employeeCode) {
    return { reason: "wrong-subject", matchedSubject: result.subject, similarity: result.similarity };
  }
  if (!result.matchesThreshold) {
    return { reason: "below-threshold", similarity: result.similarity };
  }
  return null;
}

module.exports = { classifyVerificationFailure };
