const express = require("express");
const { login, registerAdmin, me, forgotPin, resetPinWithToken } = require("../controllers/authController");
const { requireAuth } = require("../middleware/auth");
const { loginRateLimiter } = require("../middleware/rateLimit");

const router = express.Router();

router.post("/login", loginRateLimiter, login);
router.post("/admin/register", loginRateLimiter, registerAdmin);
router.post("/forgot-pin", loginRateLimiter, forgotPin);
router.post("/reset-pin", loginRateLimiter, resetPinWithToken);
router.get("/me", requireAuth, me);

module.exports = router;
