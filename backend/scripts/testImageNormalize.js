// Verifies imageNormalize.js against real sharp-generated fixtures (no
// mocks) -- this is the fix for the "No face is found" root cause: phone
// photos with EXIF orientation != 1 were being sent to CompreFace with
// pixel data still sideways.
//
// Fixtures are built with sharp itself: a base image tagged with a given
// EXIF orientation via .withMetadata({ orientation }) WITHOUT rotating its
// pixels -- exactly how a real phone camera JPEG looks (pixels as captured,
// a tag saying how to display them). This lets the test prove the actual
// rotation happened (dimensions swap, tag clears) rather than just checking
// a boolean flag.
//
// Run with: node scripts/testImageNormalize.js
const path = require("path");
const sharp = require("sharp");
const { normalizeOrientation } = require(path.join(__dirname, "../src/utils/imageNormalize"));
const { inspectImage } = require(path.join(__dirname, "../src/utils/imageInspect"));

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
  // Distinct width/height so a 90/270-degree rotation is unambiguously
  // detectable by dimension swap alone.
  const BASE_W = 40;
  const BASE_H = 60;
  const base = await sharp({ create: { width: BASE_W, height: BASE_H, channels: 3, background: { r: 200, g: 50, b: 50 } } })
    .jpeg()
    .toBuffer();

  console.log("=== Orientation 8 (the exact case from the reported failure) ===\n");
  {
    // Real capture: pixels stored 40x60, tagged 8 (270°) -- needs rotating.
    const tagged = await sharp(base).withMetadata({ orientation: 8 }).toBuffer();
    const result = await normalizeOrientation(tagged);
    assert(result.normalized === true, "orientation 8: gets normalized");
    assert(result.originalOrientation === 8, "orientation 8: reports the original tag correctly");
    const after = inspectImage(result.buffer);
    assert(after.width === BASE_H && after.height === BASE_W, `orientation 8: dimensions swap (${BASE_W}x${BASE_H} -> ${after.width}x${after.height})`);
    assert(!after.exifOrientation || after.exifOrientation === 1, "orientation 8: output carries no leftover orientation tag (genuinely upright now)");
  }

  console.log("\n=== All 8 EXIF orientation values rotate without throwing ===\n");
  for (let orientation = 1; orientation <= 8; orientation++) {
    const tagged = await sharp(base).withMetadata({ orientation }).toBuffer();
    const result = await normalizeOrientation(tagged);
    assert(!result.normalizeError, `orientation ${orientation}: normalizes without error`);
    const rotates90 = orientation >= 5 && orientation <= 8;
    const after = inspectImage(result.buffer);
    if (orientation === 1) {
      assert(result.normalized === false, "orientation 1: already upright, left untouched (no unnecessary recompression)");
    } else if (rotates90) {
      assert(after.width === BASE_H && after.height === BASE_W, `orientation ${orientation}: 90/270 rotation swaps dimensions`);
    } else {
      assert(after.width === BASE_W && after.height === BASE_H, `orientation ${orientation}: 0/180 rotation or flip keeps dimensions`);
    }
  }

  console.log("\n=== Already-correct images are never touched (no unnecessary recompression) ===\n");
  {
    const noTag = base; // no orientation tag at all
    const result = await normalizeOrientation(noTag);
    assert(result.normalized === false, "no EXIF tag at all: not normalized");
    assert(Buffer.compare(result.buffer, noTag) === 0, "no EXIF tag at all: returned buffer is byte-identical to the input");
  }
  {
    const upright = await sharp(base).withMetadata({ orientation: 1 }).toBuffer();
    const result = await normalizeOrientation(upright);
    assert(result.normalized === false, "orientation 1 (explicit): not normalized");
    assert(Buffer.compare(result.buffer, upright) === 0, "orientation 1 (explicit): returned buffer is byte-identical to the input");
  }

  console.log("\n=== Non-JPEG formats are left alone ===\n");
  {
    const png = await sharp({ create: { width: 10, height: 10, channels: 3, background: { r: 0, g: 0, b: 0 } } }).png().toBuffer();
    const result = await normalizeOrientation(png);
    assert(result.normalized === false, "PNG: not normalized (no orientation-vs-pixel mismatch to fix)");
    assert(Buffer.compare(result.buffer, png) === 0, "PNG: returned buffer is byte-identical to the input");
  }

  console.log("\n=== Corrupt/unreadable images fail open (never make things worse) ===\n");
  {
    const tagged = await sharp(base).withMetadata({ orientation: 6 }).toBuffer();
    const truncated = tagged.subarray(0, 120); // keeps the header/EXIF, guts the scan data
    const result = await normalizeOrientation(truncated);
    assert(result.normalized === false, "corrupt image: normalization does not claim success");
    assert(!!result.normalizeError, "corrupt image: the failure is reported, not silently swallowed");
    assert(Buffer.compare(result.buffer, truncated) === 0, "corrupt image: falls back to the original buffer unchanged, same as before this feature existed");
  }

  console.log(`\n${failures === 0 ? "All checks passed." : `${failures} check(s) FAILED.`}\n`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
