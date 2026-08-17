const jwt = require("jsonwebtoken");
const ApiError = require("./ApiError");

// Long enough to finish the rest of the punch form (location/odometer)
// after verifying, short enough that a verified-but-abandoned attempt can't
// be replayed later to punch in as someone else. Shared by
// faceController.verifyFace (signs) and attendanceController's
// punch-in/punch-out (verifies).
const FACE_TOKEN_TTL_SECONDS = 120;

function signFaceToken({ employeeId, similarity, photoUrl }) {
  return jwt.sign(
    { purpose: "face-verify", sub: employeeId.toString(), similarity, photoUrl },
    process.env.JWT_SECRET,
    { expiresIn: FACE_TOKEN_TTL_SECONDS }
  );
}

// Confirms a faceToken minted by verifyFace actually belongs to `employee`
// and hasn't expired/been tampered with. Throws ApiError on any problem so
// callers can just invoke it inline.
function verifyFaceToken(rawToken, employee) {
  if (!rawToken) {
    throw new ApiError(400, "Face verification is required for this account. Verify your face first.");
  }
  let decoded;
  try {
    decoded = jwt.verify(rawToken, process.env.JWT_SECRET);
  } catch {
    throw new ApiError(401, "Face verification expired or invalid. Please verify your face again.");
  }
  if (decoded.purpose !== "face-verify" || decoded.sub !== employee._id.toString()) {
    throw new ApiError(401, "Face verification does not match this account. Please verify your face again.");
  }
  return decoded; // { similarity, photoUrl }
}

module.exports = { signFaceToken, verifyFaceToken, FACE_TOKEN_TTL_SECONDS };
