const rateLimit = require("express-rate-limit");

// Coarse, IP-scoped defense in addition to the per-account lockout in
// authController.login -- the account lockout stops one account being
// brute-forced, this stops one source spraying attempts across many
// accounts (or hammering the one-time admin setup code).
const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({ success: false, message: "Too many login attempts from this network. Please try again later." });
  },
});

module.exports = { loginRateLimiter };
