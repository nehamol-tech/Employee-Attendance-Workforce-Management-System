const fs = require("fs");
const path = require("path");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const { publicUrl } = require("../middleware/upload");
const comprefaceService = require("../services/comprefaceService");
const { signFaceToken, FACE_TOKEN_TTL_SECONDS } = require("../utils/faceToken");
const { classifyVerificationFailure } = require("../services/faceVerificationPolicy");

// TEMPORARY diagnostic support for the "No face detected" investigation --
// covers BOTH punch-in/out verification (verifyFace) and one-time
// registration (registerFace), since both call CompreFace through the same
// comprefaceService.callCompreFace(). See comprefaceService.js's own
// FACE_DEBUG flag. When enabled, a photo that CompreFace couldn't find a
// face in is moved here instead of deleted, so it can actually be inspected
// afterwards (normally these are unlinked immediately and lost). NOT under
// backend/src/uploads, so it's never reachable over HTTP via the static
// /uploads mount -- these are raw employee selfies from failed attempts,
// filesystem-only. Safe to delete this whole folder and turn FACE_DEBUG off
// once the root cause is fixed.
const FACE_DEBUG = process.env.FACE_DEBUG === "true";
const FACE_DEBUG_DIR = path.join(__dirname, "..", "debug", "face-recognition-failures");

function preserveOrDeleteFailedPhoto(file, reason, employeeCode) {
  if (!FACE_DEBUG) {
    fs.unlink(file.path, () => {});
    return;
  }
  fs.mkdir(FACE_DEBUG_DIR, { recursive: true }, (mkdirErr) => {
    if (mkdirErr) {
      console.error("[face-debug] could not create debug dir, deleting photo instead:", mkdirErr);
      fs.unlink(file.path, () => {});
      return;
    }
    const dest = path.join(FACE_DEBUG_DIR, `${employeeCode}_${Date.now()}_${reason}${path.extname(file.path)}`);
    fs.rename(file.path, dest, (renameErr) => {
      if (renameErr) {
        console.error("[face-debug] could not preserve failed face photo:", renameErr);
        fs.unlink(file.path, () => {});
      } else {
        console.log(`[face-debug] preserved failed face photo (${reason}): ${dest}`);
      }
    });
  });
}

// Employee registers their own face: exactly 3 photos captured by the app's
// live face-detection camera, uploaded together. All 3 must succeed against
// CompreFace before the employee is marked face-registered -- a partial
// failure must never leave the app thinking registration succeeded when
// CompreFace doesn't actually have (all of) the data.
const registerFace = asyncHandler(async (req, res) => {
  const files = req.files || [];
  if (files.length !== 3) {
    for (const file of files) fs.unlink(file.path, () => {});
    throw new ApiError(400, "Exactly 3 photos are required to register your face.");
  }

  const employee = req.employee;
  const subject = employee.employeeCode;

  // Re-registering (new phone, poor original lighting, admin asked for a
  // redo) replaces old face data outright rather than adding to it -- mixing
  // old and new examples under one subject can only ever make future
  // matches less reliable, never more.
  await comprefaceService.deleteSubject(subject);

  try {
    for (let i = 0; i < files.length; i++) {
      await comprefaceService.addFaceExample(subject, files[i].path, { employeeCode: employee.employeeCode, photoIndex: i + 1 });
    }
  } catch (err) {
    await comprefaceService.deleteSubject(subject); // don't leave a partial 1-2 example registration
    // err.retryable === false means CompreFace gave a real, final answer
    // about the photo itself (most commonly "no face found") -- that's the
    // employee's problem to fix (retake the photo), not ours, so it should
    // read as a normal 400, not a 502 "something's wrong on our end".
    const statusCode = err.retryable === false ? 400 : 502;
    // Preserve all 3 (under FACE_DEBUG -- see preserveOrDeleteFailedPhoto)
    // rather than just the one that errored: same investigation as
    // verifyFace's "no face detected", and CompreFace's addFaceExample goes
    // through the identical callCompreFace() call, so this is very likely
    // the same underlying issue showing up in registration too.
    const reason = err.retryable === false ? "register-compreface-4xx-or-unconfigured" : "register-network-or-5xx";
    for (const file of files) preserveOrDeleteFailedPhoto(file, reason, employee.employeeCode);
    throw new ApiError(statusCode, err.message || "Could not register your face. Please try again.");
  }

  employee.faceRegistered = true;
  employee.faceRegisteredAt = new Date();
  await employee.save();

  // The 3 enrollment photos are kept only for admin troubleshooting (e.g.
  // "why does this employee keep failing verification") -- CompreFace
  // itself is the source of truth for actual recognition, not these files.
  res.json({
    success: true,
    message: "Face registered. You'll now verify your face to punch in and out.",
    photos: files.map((f) => publicUrl("face-registration", f.filename)),
  });
});

// Employee submits one live-captured frame. Confirms it against CompreFace
// AND -- critically -- that the best match is THIS employee's own subject,
// not just "some known face"; otherwise employee A could verify using
// employee B's face if B ever stood in frame. On success, returns a
// short-lived signed token the mobile app then attaches to the actual
// punch-in/out call; attendanceController verifies that token itself
// server-side rather than trusting the client's word that this step passed.
const verifyFace = asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, "A photo is required.");

  const employee = req.employee;
  if (!employee.faceRegistered) {
    fs.unlink(req.file.path, () => {});
    throw new ApiError(400, "Face not registered yet. Register your face first.");
  }

  let result;
  try {
    result = await comprefaceService.recognizeFace(req.file.path, { employeeCode: employee.employeeCode });
  } catch (err) {
    // Same distinction as registerFace: CompreFace itself (this version)
    // responds with a 4xx -- not an empty result -- when it can't find a
    // face at all, which is the single most common real-world case here
    // (bad framing/lighting). That's the employee's to fix by retrying,
    // not a "the service is down" 502.
    //
    // NOTE: this branch is also hit when COMPREFACE_API_URL/COMPREFACE_API_KEY
    // are missing (see comprefaceService.callCompreFace) -- both currently
    // surface as this same "no face detected" message. Under investigation;
    // see FACE_DEBUG logging for which case actually happened.
    if (err.retryable === false) {
      preserveOrDeleteFailedPhoto(req.file, "compreface-4xx-or-unconfigured", employee.employeeCode);
      throw new ApiError(422, "No face detected. Make sure your face is clearly visible and try again.");
    }
    fs.unlink(req.file.path, () => {});
    throw new ApiError(502, err.message || "Could not reach the face recognition service. Please try again.");
  }

  if (!result.faceDetected) {
    // CompreFace responded 200 OK but its own result set was empty -- it ran
    // successfully and found no face in the pixels it received.
    preserveOrDeleteFailedPhoto(req.file, "compreface-empty-result", employee.employeeCode);
    throw new ApiError(422, "No face detected. Make sure your face is clearly visible and try again.");
  }
  const failure = classifyVerificationFailure(result, employee.employeeCode);
  if (failure) {
    fs.unlink(req.file.path, () => {});
    if (FACE_DEBUG) {
      // Never the photo/embedding -- just which subject CompreFace actually
      // matched and the numeric score, so a wrong-subject rejection is
      // distinguishable from a below-threshold one after the fact.
      console.log(`[face-debug] verify rejected (${failure.reason})`, JSON.stringify({ employeeCode: employee.employeeCode, ...failure }));
    }
    // Same rejection either way (identity mismatch OR below-threshold both
    // fail verification) -- only the message differs, so it stops blaming
    // "lighting" for a wrong-subject match, which lighting can't cause.
    const message =
      failure.reason === "wrong-subject"
        ? "Face not recognized. Please try again, making sure only your face is in view."
        : "Face not recognized clearly enough. Try again in good, even lighting, facing the camera directly.";
    throw new ApiError(401, message);
  }

  // Verified -- this photo becomes the actual punch's selfie (same audit
  // trail selfies have always had), referenced by path inside the signed
  // token so punch-in/out doesn't need the photo uploaded a second time.
  const photoUrl = publicUrl("selfies", req.file.filename);
  const faceToken = signFaceToken({ employeeId: employee._id, similarity: result.similarity, photoUrl });

  res.json({ success: true, faceToken, similarity: result.similarity, photoUrl, expiresInSeconds: FACE_TOKEN_TTL_SECONDS });
});

module.exports = { registerFace, verifyFace };
