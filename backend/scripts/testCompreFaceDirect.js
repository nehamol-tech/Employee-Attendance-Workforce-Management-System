// Diagnostic script for the "No face detected" investigation -- sends one
// real photo straight to CompreFace, two ways:
//
//   1. Through the actual production code path (comprefaceService.recognizeFace,
//      unmodified) -- reproduces exactly what happens today for a real
//      verify attempt.
//   2. A local-only variant of the same request with an explicit
//      "image/jpeg" Content-Type on the multipart part, to test the
//      content-type hypothesis (comprefaceService.js currently sends
//      `new Blob([buffer])` with NO type set -- see callCompreFace).
//
// This never touches any employee/attendance data and makes no changes to
// CompreFace or the app; it's a pure read-only diagnostic.
//
// Usage:
//   node scripts/testCompreFaceDirect.js <path-to-jpg-or-png>
//
// Good inputs to try: a preserved failure from FACE_DEBUG_DIR
// (backend/src/debug/face-verification-failures/, once FACE_DEBUG=true has
// caught at least one), or any employee's face-registration enrollment photo
// under backend/src/uploads/face-registration/ (known to contain a real,
// previously-working face).
const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

const { inspectImage } = require(path.join(__dirname, "../src/utils/imageInspect"));
const comprefaceService = require(path.join(__dirname, "../src/services/comprefaceService"));

const BASE_URL = process.env.COMPREFACE_API_URL;
const API_KEY = process.env.COMPREFACE_API_KEY;

function summarize(body) {
  if (!body || typeof body !== "object") return body;
  if (Array.isArray(body.result)) {
    return {
      resultCount: body.result.length,
      faces: body.result.map((f) => ({
        probability: f.box?.probability ?? null,
        topSubject: f.subjects?.[0]?.subject ?? null,
        topSimilarity: f.subjects?.[0]?.similarity ?? null,
      })),
    };
  }
  return { message: body.message, code: body.code };
}

// A minimal, local-only reimplementation of callCompreFace's request, EXCEPT
// with an explicit image/jpeg Content-Type on the multipart part -- isolates
// whether that specific gap explains the "200 OK, empty result" symptom.
// Deliberately not touching comprefaceService.js itself for this experiment.
async function recognizeWithExplicitContentType(filePath) {
  const buffer = fs.readFileSync(filePath);
  const form = new FormData();
  form.append("file", new Blob([buffer], { type: "image/jpeg" }), "image.jpg");

  const res = await fetch(`${BASE_URL}/recognition/recognize?limit=1&prediction_count=1`, {
    method: "POST",
    headers: { "x-api-key": API_KEY },
    body: form,
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, body };
}

async function main() {
  const imagePath = process.argv[2];
  if (!imagePath) {
    console.error("Usage: node scripts/testCompreFaceDirect.js <path-to-image>");
    process.exit(1);
  }
  if (!fs.existsSync(imagePath)) {
    console.error(`File not found: ${imagePath}`);
    process.exit(1);
  }

  console.log("=== Config ===");
  console.log(`COMPREFACE_API_URL: ${BASE_URL || "(not set)"}`);
  console.log(`COMPREFACE_API_KEY: ${API_KEY ? "(set, " + API_KEY.length + " chars)" : "(not set)"}`);
  console.log(`COMPREFACE_SIMILARITY_THRESHOLD: ${process.env.COMPREFACE_SIMILARITY_THRESHOLD || "(default 0.85)"}`);

  console.log("\n=== Image ===");
  const inspection = inspectImage(imagePath);
  console.log(inspection);
  if (inspection.exifOrientation && inspection.exifOrientation !== 1) {
    console.log(
      `NOTE: EXIF orientation is ${inspection.exifOrientation} (not 1/upright) -- the raw pixel data is stored rotated relative to how it displays.`
    );
  }

  console.log("\n=== 1. Production code path (comprefaceService.recognizeFace, unmodified) ===");
  try {
    const result = await comprefaceService.recognizeFace(imagePath, { purpose: "diagnostic-script" });
    console.log("Result:", result);
    console.log(result.faceDetected ? "-> Face WAS detected via the real code path." : "-> No face detected via the real code path.");
  } catch (err) {
    console.log("Threw an error:", { message: err.message, retryable: err.retryable, compreFaceCode: err.compreFaceCode });
  }

  if (!BASE_URL || !API_KEY) {
    console.log("\nSkipping content-type experiment -- COMPREFACE_API_URL/COMPREFACE_API_KEY not configured.");
    return;
  }

  console.log("\n=== 2. Same request, but with an explicit 'image/jpeg' Content-Type ===");
  console.log("(Testing whether the missing Content-Type in production's Blob is the cause.)");
  try {
    const { status, ok, body } = await recognizeWithExplicitContentType(imagePath);
    console.log(`HTTP ${status} (ok: ${ok})`);
    console.log("Body:", summarize(body));
    const faceCount = Array.isArray(body.result) ? body.result.length : 0;
    console.log(faceCount > 0 ? "-> Face WAS detected with explicit Content-Type." : "-> No face detected with explicit Content-Type either.");
  } catch (err) {
    console.log("Request failed:", err.message);
  }

  console.log("\n=== How to read this ===");
  console.log("- Both attempts found a face      -> the Content-Type gap is NOT the (sole) cause; look at CompreFace service health/config.");
  console.log("- Only #2 (explicit type) found a face -> the missing Content-Type in comprefaceService.js is very likely the root cause.");
  console.log("- Neither attempt found a face     -> CompreFace itself is not detecting this face; check its detector/model container logs,");
  console.log("                                      or (if this is a good, known-clear photo) the CompreFace service is broadly degraded.");
  console.log("- Either attempt errored/timed out -> connectivity/service-health issue, consistent with the earlier 502s.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
