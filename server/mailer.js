import nodemailer from 'nodemailer';

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    return null;
  }

  transporter = nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: { user, pass },
  });
  return transporter;
}

export async function sendNotificationEmail({ to, subject, text, html }) {
  if (!to) return { sent: false, reason: 'no_recipient' };
  const from = process.env.SMTP_FROM || 'BSC IELO Travel Authority <no-reply@bsc.edu.ph>';
  const tx = getTransporter();

  if (!tx) {
    console.log(`[EMAIL PREVIEW] To: ${to} | Subject: ${subject}\n  ${text}`);
    return { sent: false, reason: 'smtp_not_configured' };
  }

  try {
    await tx.sendMail({ from, to, subject, text, html });
    return { sent: true };
  } catch (err) {
    console.error(`[EMAIL ERROR] Failed sending to ${to}:`, err.message);
    return { sent: false, reason: err.message };
  }
}

export function appBaseUrl() {
  return (
    process.env.APP_BASE_URL ||
    process.env.APP_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : 'https://travelauthority.vercel.app')
  ).replace(/\/+$/, '');
}

export function portalUrlFor(trackingCode) {
  return `${appBaseUrl()}/portal?code=${encodeURIComponent(trackingCode)}`;
}

export function loginUrl() {
  return `${appBaseUrl()}/login`;
}
