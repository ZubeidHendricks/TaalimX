// SMTP transport. Templates live in services/notifications.js (one layout for every message).
const nodemailer = require('nodemailer');

const isConfigured = () => Boolean(process.env.SMTP_HOST);

let transporter;
function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: String(process.env.SMTP_PORT) === '465',
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
    });
  }
  return transporter;
}

async function sendMail({ to, subject, html, text }) {
  if (!isConfigured()) throw new Error('SMTP is not configured');
  return getTransporter().sendMail({
    from: process.env.SMTP_FROM || '"TaalimX" <notifications@taalimx.com>',
    to, subject, html, text
  });
}

const verifyEmailConfig = async () => {
  if (!isConfigured()) return false;
  try {
    await getTransporter().verify();
    return true;
  } catch (error) {
    console.error('Email server configuration error:', error.message);
    return false;
  }
};

module.exports = { isConfigured, sendMail, verifyEmailConfig };
