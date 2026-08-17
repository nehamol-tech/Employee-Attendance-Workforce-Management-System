const fs = require("fs");
const { inspectImage } = require("../utils/imageInspect");
const { normalizeOrientation } = require("../utils/imageNormalize");

const BASE_URL = process.env.COMPREFACE_API_URL;
const API_KEY = process.env.COMPREFACE_API_KEY;
const SIMILARITY_THRESHOLD = Number(process.env.COMPREFACE_SIMILARITY_THRESHOLD || 0.85);

const RETRYABLE_ATTEMPTS = 3;
const RETRY_DELAY_MS = 500;

// TEMPORARY diagnostic flag for the "No face detected" investigation --
// set FACE_DEBUG=true in .env to log request/response details for every
// CompreFace call (image shape, HTTP status, curated response). Off by
// default so normal operation stays quiet. Safe to remove once the root
// cause is confirmed and fixed.
const FACE_DEBUG = process.env.FACE_DEBUG === "true";

function faceDebugLog(event, data) {
  if (!FACE_DEBUG) return;
  // Deliberately curated fields only -- never log the API key, raw image
  // bytes, or any embedding vector CompreFace might return.
  console.log(`[face-debug] ${event}`, JSON.stringify(data));
}

// Picks out only the fields worth logging from a CompreFace response body --
// face count/box/probability/top-match, never a raw embedding vector (only
// present at all if face_plugins=calculator were requested, which it isn't
// here, but this stays defensive regardless).
function summarizeCompreFaceBody(body) {
  if (!body || typeof body !== "object") return body;
  if (Array.isArray(body.result)) {
    return {
      resultCount: body.result.length,
      faces: body.result.map((f) => ({
        probability: f.box?.probability ?? null,
        box:
          f.box != null
            ? { x_min: f.box.x_min, y_min: f.box.y_min, x_max: f.box.x_max, y_max: f.box.y_max }
            : null,
        topSubject: f.subjects?.[0]?.subject ?? null,
        topSimilarity: f.subjects?.[0]?.similarity ?? null,
      })),
    };
  }
  return { message: body.message, code: body.code };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Wraps a CompreFace call with a couple of short retries for transient
// network/5xx failures only -- a legitimate "no face found" or "no match"
// response is not an error and must never be retried (retrying that just
// delays a real, correct answer).
async function withRetry(fn) {
  let lastErr;
  for (let attempt = 1; attempt <= RETRYABLE_ATTEMPTS; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!err.retryable || attempt === RETRYABLE_ATTEMPTS) throw err;
      await sleep(RETRY_DELAY_MS * attempt);
    }
  }
  throw lastErr;
}

async function callCompreFace(path, filePath, logContext = {}) {
  if (!BASE_URL || !API_KEY) {
    faceDebugLog("not-configured", { path, ...logContext, hasBaseUrl: !!BASE_URL, hasApiKey: !!API_KEY });
    const err = new Error("Face recognition is not configured on this server (COMPREFACE_API_URL/COMPREFACE_API_KEY missing).");
    err.retryable = false;
    throw err;
  }

  // Normalized once, outside the retry loop, so a transient network/5xx
  // retry doesn't redo the decode/rotate/encode work three times over.
  // Fails open (see imageNormalize.js): if this can't normalize for any
  // reason, rawBuffer passes through unchanged, exactly like before this
  // existed.
  const rawBuffer = fs.readFileSync(filePath);
  const { buffer, normalized, originalOrientation, normalizeError } = await normalizeOrientation(rawBuffer);

  return withRetry(async () => {
    const form = new FormData();
    form.append("file", new Blob([buffer]), "image.jpg");

    if (FACE_DEBUG) {
      faceDebugLog("request", { path, ...logContext, ...inspectImage(buffer), originalOrientation, normalized, normalizeError });
    }

    let res;
    try {
      res = await fetch(`${BASE_URL}${path}`, {
        method: "POST",
        headers: { "x-api-key": API_KEY },
        body: form,
        signal: AbortSignal.timeout(15000),
      });
    } catch (networkErr) {
      // Connection refused, DNS failure, timeout -- CompreFace itself may
      // just be momentarily busy (it's a GPU/CPU-bound recognition service
      // under Docker), so this class of failure is worth a retry.
      faceDebugLog("network-error", { path, ...logContext, message: networkErr.message });
      const err = new Error("Could not reach the face recognition service.");
      err.retryable = true;
      err.cause = networkErr;
      throw err;
    }

    const body = await res.json().catch(() => ({}));
    faceDebugLog("response", { path, ...logContext, status: res.status, ok: res.ok, body: summarizeCompreFaceBody(body) });

    if (res.status >= 500) {
      const err = new Error(body.message || "Face recognition service error.");
      err.retryable = true;
      throw err;
    }
    if (!res.ok) {
      // 4xx (bad image, no face detected, etc.) is a real, final answer --
      // never retryable.
      const err = new Error(body.message || `Face recognition request failed (${res.status}).`);
      err.retryable = false;
      err.compreFaceCode = body.code;
      throw err;
    }
    return body;
  });
}

// Registers one face example against `subject` (the employee's code) in
// CompreFace's Face Collection. Called 3x during registration, once per
// captured photo -- CompreFace itself handles storing multiple embeddings
// per subject and matching against the best one.
async function addFaceExample(subject, filePath, logContext = {}) {
  const data = await callCompreFace(`/recognition/faces?subject=${encodeURIComponent(subject)}`, filePath, {
    purpose: "register",
    subject,
    ...logContext,
  });
  return data; // { image_id, subject }
}

// Recognizes the face(s) in `filePath` against every known subject, and
// returns the single best match (if any) plus whether it clears the
// similarity bar. Deliberately does NOT check whether the match is for any
// *particular* employee -- that comparison belongs to the caller, which
// knows who's actually logged in (see faceController.verifyFace).
//
// logContext is optional and diagnostic-only (see FACE_DEBUG above) -- it's
// just tagged onto the request/response log lines so they're traceable back
// to a specific employee/attempt, never used in the actual recognition logic.
async function recognizeFace(filePath, logContext = {}) {
  const data = await callCompreFace("/recognition/recognize?limit=1&prediction_count=1", filePath, {
    purpose: "verify",
    ...logContext,
  });
  const face = data.result?.[0];
  const bestMatch = face?.subjects?.[0] || null;

  return {
    faceDetected: !!face,
    faceProbability: face?.box?.probability ?? null,
    subject: bestMatch?.subject ?? null,
    similarity: bestMatch?.similarity ?? null,
    matchesThreshold: !!bestMatch && bestMatch.similarity >= SIMILARITY_THRESHOLD,
  };
}

// Used when an employee is deleted (see employeeController.deleteEmployee)
// or re-registers their face from scratch -- removes every stored example
// for that subject so old face data doesn't linger or get matched against.
async function deleteSubject(subject) {
  if (!BASE_URL || !API_KEY) return; // not configured -- nothing to clean up
  try {
    await fetch(`${BASE_URL}/recognition/subjects/${encodeURIComponent(subject)}`, {
      method: "DELETE",
      headers: { "x-api-key": API_KEY },
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    // Best-effort: a dangling CompreFace subject for a deleted employee is
    // harmless (nobody can log in as them to trigger a match), so a cleanup
    // failure here shouldn't block the employee deletion itself.
  }
}

module.exports = { addFaceExample, recognizeFace, deleteSubject, SIMILARITY_THRESHOLD };
