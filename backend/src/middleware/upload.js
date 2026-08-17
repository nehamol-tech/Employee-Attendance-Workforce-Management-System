const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const ApiError = require("../utils/ApiError");

const UPLOAD_ROOT = path.join(__dirname, "..", "uploads");
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_FILE_BYTES = 6 * 1024 * 1024; // 6 MB, generous for a compressed phone photo

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

// One subfolder per photo type (selfies, odometer, bills) so admin review
// and future retention-purge jobs can target a category without a DB join.
function storageFor(subfolder) {
  const dir = path.join(UPLOAD_ROOT, subfolder);
  ensureDir(dir);

  return multer.diskStorage({
    destination: (req, file, cb) => cb(null, dir),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname) || ".jpg";
      const employeeCode = req.employee ? req.employee.employeeCode : "unknown";
      const unique = crypto.randomBytes(6).toString("hex");
      cb(null, `${employeeCode}_${Date.now()}_${unique}${ext}`);
    },
  });
}

function fileFilter(req, file, cb) {
  if (!ALLOWED_MIME.has(file.mimetype)) {
    return cb(new ApiError(400, "Only JPEG, PNG, or WEBP photos are allowed"));
  }
  cb(null, true);
}

function uploaderFor(subfolder) {
  return multer({
    storage: storageFor(subfolder),
    fileFilter,
    limits: { fileSize: MAX_FILE_BYTES },
  });
}

// For routes that accept multiple photo fields at once (e.g. punch in/out
// sends a selfie + an odometer photo in one request), route each fieldname
// to its own subfolder within a single multer instance.
function multiUploader(fieldToSubfolder) {
  const storage = multer.diskStorage({
    destination: (req, file, cb) => {
      const subfolder = fieldToSubfolder[file.fieldname];
      if (!subfolder) return cb(new ApiError(400, `Unexpected file field: ${file.fieldname}`));
      const dir = path.join(UPLOAD_ROOT, subfolder);
      ensureDir(dir);
      cb(null, dir);
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname) || ".jpg";
      const employeeCode = req.employee ? req.employee.employeeCode : "unknown";
      const unique = crypto.randomBytes(6).toString("hex");
      cb(null, `${employeeCode}_${Date.now()}_${unique}${ext}`);
    },
  });

  return multer({ storage, fileFilter, limits: { fileSize: MAX_FILE_BYTES } });
}

// Public URL path (server mounts /uploads as static) for a file multer saved.
function publicUrl(subfolder, filename) {
  return `/uploads/${subfolder}/${filename}`;
}

// fileFilter (above) only sees the client-declared Content-Type on the
// multipart part -- trivially spoofable (a plain-text file sent with
// "type=image/jpeg" sails straight through it). This checks the actual
// leading bytes of the file multer already wrote to disk against known
// image signatures, so a non-image can't be renamed/relabeled its way in.
const SIGNATURES = {
  jpeg: [0xff, 0xd8, 0xff],
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
};

function matchesSignature(buffer, signature) {
  return signature.every((byte, i) => buffer[i] === byte);
}

function isValidImageBuffer(buffer) {
  if (matchesSignature(buffer, SIGNATURES.jpeg)) return true;
  if (matchesSignature(buffer, SIGNATURES.png)) return true;
  // WEBP is a RIFF container: bytes 0-3 "RIFF", bytes 8-11 "WEBP".
  if (buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") {
    return true;
  }
  return false;
}

function collectUploadedFiles(req) {
  const files = [];
  if (req.file) files.push(req.file);
  if (req.files) {
    if (Array.isArray(req.files)) {
      files.push(...req.files);
    } else {
      for (const fieldFiles of Object.values(req.files)) files.push(...fieldFiles);
    }
  }
  return files;
}

// Route middleware: mount immediately after the multer instance (uploaderFor(...)
// or multiUploader(...).fields(...)) so req.file/req.files are already populated.
function verifyImageSignature(req, res, next) {
  const files = collectUploadedFiles(req);
  if (files.length === 0) return next();

  const invalid = files.find((file) => {
    try {
      const fd = fs.openSync(file.path, "r");
      const buffer = Buffer.alloc(12);
      fs.readSync(fd, buffer, 0, 12, 0);
      fs.closeSync(fd);
      return !isValidImageBuffer(buffer);
    } catch {
      return true;
    }
  });

  if (invalid) {
    // Clean up every file from this request, not just the bad one -- a
    // rejected request shouldn't leave partial uploads on disk.
    for (const file of files) fs.unlink(file.path, () => {});
    return next(new ApiError(400, `${invalid.fieldname} does not appear to be a valid JPEG, PNG, or WEBP image`));
  }

  next();
}

module.exports = { uploaderFor, multiUploader, publicUrl, UPLOAD_ROOT, verifyImageSignature };
