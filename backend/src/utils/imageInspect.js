const fs = require("fs");

// Deliberately dependency-free (unlike imageNormalize.js, which uses sharp)
// best-effort image introspection -- used for diagnostics (FACE_DEBUG in
// comprefaceService.js/faceController.js) AND to cheaply decide whether
// imageNormalize.js needs to do any real work at all. Never throws: any
// parsing failure just yields nulls, since this must never be able to break
// a real request.

function detectFormat(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "jpeg";
  const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (pngSignature.every((b, i) => buffer[i] === b)) return "png";
  if (buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return "webp";
  return "unknown";
}

// Scans JPEG markers for a SOFn segment (baseline/progressive frame header),
// which carries the actual pixel dimensions.
function readJpegDimensions(buffer) {
  let offset = 2; // past the SOI marker (FFD8)
  while (offset < buffer.length - 1) {
    if (buffer[offset] !== 0xff) {
      offset++;
      continue;
    }
    const marker = buffer[offset + 1];
    if (marker === 0xff) {
      offset++; // padding byte
      continue;
    }
    // Markers with no length field: TEM, RSTn, SOI, EOI.
    if (marker === 0x01 || marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    if (offset + 4 > buffer.length) break;
    const segmentLength = buffer.readUInt16BE(offset + 2);
    // SOF0-SOF15, excluding DHT(C4)/JPG(C8)/DAC(CC) which share the range but aren't frame headers.
    const isSOF = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSOF) {
      if (offset + 9 > buffer.length) return null;
      return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) };
    }
    if (marker === 0xda) break; // start-of-scan -- no more header markers after this
    offset += 2 + segmentLength;
  }
  return null;
}

// "Exif" followed by two 0x00 bytes -- the fixed 6-byte header that starts
// every APP1/Exif segment. Compared byte-by-byte (not as a string literal)
// so the source file never has to carry a raw NUL byte.
const EXIF_HEADER_BYTES = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00];

function hasExifHeader(buffer, offset) {
  if (offset + EXIF_HEADER_BYTES.length > buffer.length) return false;
  return EXIF_HEADER_BYTES.every((b, i) => buffer[offset + i] === b);
}

// Reads the EXIF Orientation tag (0x0112) out of the APP1/Exif segment, if
// present. Returns the raw 1-8 orientation value, or null if there's no EXIF
// block or no orientation tag (both are common and not themselves a problem).
function readJpegExifOrientation(buffer) {
  let offset = 2;
  while (offset < buffer.length - 4) {
    if (buffer[offset] !== 0xff) {
      offset++;
      continue;
    }
    const marker = buffer[offset + 1];
    if (marker === 0x01 || marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    if (offset + 4 > buffer.length) break;
    const segmentLength = buffer.readUInt16BE(offset + 2);
    if (marker === 0xe1) {
      const segStart = offset + 4;
      if (!hasExifHeader(buffer, segStart)) {
        offset += 2 + segmentLength;
        continue;
      }
      const tiffStart = segStart + 6;
      const byteOrder = buffer.toString("ascii", tiffStart, tiffStart + 2);
      const little = byteOrder === "II";
      const u16 = (o) => (little ? buffer.readUInt16LE(o) : buffer.readUInt16BE(o));
      const u32 = (o) => (little ? buffer.readUInt32LE(o) : buffer.readUInt32BE(o));
      const ifd0Offset = tiffStart + u32(tiffStart + 4);
      if (ifd0Offset + 2 > buffer.length) return null;
      const numEntries = u16(ifd0Offset);
      for (let i = 0; i < numEntries; i++) {
        const entryOffset = ifd0Offset + 2 + i * 12;
        if (entryOffset + 12 > buffer.length) break;
        if (u16(entryOffset) === 0x0112) return u16(entryOffset + 8);
      }
      return null;
    }
    if (marker === 0xda) break;
    offset += 2 + segmentLength;
  }
  return null;
}

function readPngDimensions(buffer) {
  if (buffer.length < 24) return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function readWebpDimensions(buffer) {
  if (buffer.length < 30) return null;
  const chunk = buffer.toString("ascii", 12, 16);
  if (chunk === "VP8X") {
    return {
      width: 1 + (buffer[24] | (buffer[25] << 8) | (buffer[26] << 16)),
      height: 1 + (buffer[27] | (buffer[28] << 8) | (buffer[29] << 16)),
    };
  }
  if (chunk === "VP8 ") {
    return { width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === "VP8L") {
    const b0 = buffer[21], b1 = buffer[22], b2 = buffer[23], b3 = buffer[24];
    return {
      width: 1 + (((b1 & 0x3f) << 8) | b0),
      height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)),
    };
  }
  return null;
}

// Accepts either a file path or an already-read Buffer.
function inspectImage(pathOrBuffer) {
  try {
    const buffer = Buffer.isBuffer(pathOrBuffer) ? pathOrBuffer : fs.readFileSync(pathOrBuffer);
    const format = detectFormat(buffer);
    let dims = null;
    let exifOrientation = null;
    if (format === "jpeg") {
      dims = readJpegDimensions(buffer);
      exifOrientation = readJpegExifOrientation(buffer);
    } else if (format === "png") {
      dims = readPngDimensions(buffer);
    } else if (format === "webp") {
      dims = readWebpDimensions(buffer);
    }
    return {
      format,
      sizeBytes: buffer.length,
      width: dims?.width ?? null,
      height: dims?.height ?? null,
      exifOrientation,
    };
  } catch (err) {
    return { format: "unknown", sizeBytes: null, width: null, height: null, exifOrientation: null, inspectError: err.message };
  }
}

module.exports = { inspectImage };
