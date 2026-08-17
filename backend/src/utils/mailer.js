const nodemailer = require("nodemailer");

// Lazily created so a missing GMAIL_USER/GMAIL_APP_PASSWORD doesn't crash the
// server at boot -- only forgotPin (the one thing that needs it) fails, with
// a clear error, instead of every request.
let transporter = null;

function getTransporter() {
  if (transporter) return transporter;

  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  if (!user || !pass) {
    throw new Error(
      "GMAIL_USER and GMAIL_APP_PASSWORD must be set in .env to send email (see .env.example for how to generate a Gmail App Password)."
    );
  }

  transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass },
  });
  return transporter;
}

async function sendMail({ to, subject, html }) {
  const from = process.env.GMAIL_USER;
  await getTransporter().sendMail({ from: `"Aadrik Tracker" <${from}>`, to, subject, html });
}

module.exports = { sendMail };
