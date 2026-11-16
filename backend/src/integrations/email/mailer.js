'use strict';
const nodemailer = require('nodemailer');
const env = require('../../config/env');
const logger = require('../../config/logger');

let transport = null;
function get() {
  if (!env.SMTP_HOST) return null; // credentials pending: emails are logged (without content) and kept pending
  if (!transport) {
    transport = nodemailer.createTransport({ host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined });
  }
  return transport;
}

async function send({ to, subject, text, html }) {
  const t = get();
  if (!t) { logger.info({ to: to.replace(/(.).+(@.+)/, '$1***$2'), subject }, 'SMTP not configured: email not sent'); return { sent: false }; }
  await t.sendMail({ from: env.MAIL_FROM, to, subject, text, html });
  return { sent: true };
}

module.exports = { send, isConfigured: () => Boolean(env.SMTP_HOST) };
