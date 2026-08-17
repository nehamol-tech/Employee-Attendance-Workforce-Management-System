// EXIF-orientation normalization for images sent to CompreFace -- see the
// "No face is found" investigation: phone cameras often store JPEG pixel
// data in sensor order and rely on the EXIF Orientation tag to say how it
// should be rotated for display. CompreFace's detector reads raw pixels and
// never looks at that tag, so an orientation != 1 photo (e.g. 8, a 270°
// rotation) lands on the detector still sideways, and "no face found" is
// the correct, honest answer to what it was actually given.
//
// This normalizes a copy of the image IN MEMORY ONLY, purely for the
// outbound CompreFace request -- it never touches the file on disk (the
// original upload used for the audit-trail selfie / registration photos is
// completely unaffected) and never writes a temp file.
//
// Fails open by design: if sharp isn't installed/loadable at all, or if it
// throws on a specific image (corrupt/unreadable), this falls back to the
// original buffer -- CompreFace's own validation then handles it exactly as
// it did before this change existed. Normalization can never be the reason
// a request fails harder than it already would have.
let sharp = null;
try {
  sharp = require("sharp");
} catch (err) {
  console.error("[image-normalize] sharp is unavailable -- orientation normalization disabled, images will be sent to CompreFace as-is:", err.message);
}

const { inspectImage } = require("./imageInspect");

// Returns { buffer, normalized, originalOrientation, normalizeError }.
// `buffer` is what should actually be sent -- either the untouched input
// (normalized: false) or an upright, re-encoded copy (normalized: true).
async function normalizeOrientation(buffer) {
  const { format, exifOrientation } = inspectImage(buffer);

  // Nothing to do: no sharp available, not a JPEG (PNG/WEBP as produced by
  // this app's upload pipeline don't carry this kind of tag/pixel
  // mismatch), no orientation tag, or already upright.
  if (!sharp || format !== "jpeg" || !exifOrientation || exifOrientation === 1) {
    return { buffer, normalized: false, originalOrientation: exifOrientation };
  }

  try {
    // .rotate() with no arguments reads the EXIF Orientation tag and
    // applies it as a real pixel transform; the output's own metadata is
    // then upright (orientation 1/absent) -- CompreFace sees a correctly
    // oriented image with no tag left to reinterpret.
    const upright = await sharp(buffer).rotate().toBuffer();
    return { buffer: upright, normalized: true, originalOrientation: exifOrientation };
  } catch (err) {
    return { buffer, normalized: false, originalOrientation: exifOrientation, normalizeError: err.message };
  }
}

module.exports = { normalizeOrientation };
