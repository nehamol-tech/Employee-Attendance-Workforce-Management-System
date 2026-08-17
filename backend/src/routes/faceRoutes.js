const express = require("express");
const { registerFace, verifyFace } = require("../controllers/faceController");
const { requireAuth } = require("../middleware/auth");
const { uploaderFor, verifyImageSignature } = require("../middleware/upload");

const router = express.Router();

router.use(requireAuth);

// 3 enrollment photos, kept only for admin troubleshooting -- CompreFace
// itself (not this folder) is the source of truth for recognition.
const registerUpload = uploaderFor("face-registration").array("photos", 3);
// Reuses the same "selfies" subfolder punch-in/out already writes to --
// a verified frame IS that punch's selfie, just captured automatically.
const verifyUpload = uploaderFor("selfies").single("photo");

router.post("/register", registerUpload, verifyImageSignature, registerFace);
router.post("/verify", verifyUpload, verifyImageSignature, verifyFace);

module.exports = router;
