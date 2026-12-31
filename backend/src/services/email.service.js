import nodemailer from "nodemailer";
import { readFile } from "node:fs/promises";
import { buildIllustratedEmail, buildPasswordResetEmail } from "../templates/emailTemplates.js";
import { isGmailConfigured, sendGmail } from "./gmailTransport.js";

let transporter;
const systemName = 'Parcel Nexus';

function hostedEmailIllustration(filename) {
  if (!/^(account|notice)-[a-z-]+\.jpg$/.test(filename || '')) return null;
  try {
    const base = new URL(process.env.EMAIL_ASSET_BASE_URL?.trim() || getFrontendUrl());
    const host = base.hostname.replace(/\.$/, '');
    const privateHost = !host.includes('.') || /\.(localhost|local|internal)$/.test(host)
      || /^(0\.|127\.|10\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
    if (base.protocol !== 'https:' || privateHost || base.username || base.password) return null;
    return new URL(`/email/${filename}`, base).href;
  } catch {
    return null;
  }
}

async function emailIllustration(filename) {
  if (!/^(account|notice)-[a-z-]+\.jpg$/.test(filename || '')) return {};
  const hostedUrl = hostedEmailIllustration(filename);
  if (hostedUrl) return { imageUrl: hostedUrl };
  try {
    const content = await readFile(new URL(`../../assets/email/${filename}`, import.meta.url));
    const cid = `${filename}@parcel-nexus`;
    return {
      imageUrl: `cid:${cid}`,
      attachments: [{ filename, content, contentType: 'image/jpeg', contentDisposition: 'inline', cid }]
    };
  } catch {
    return {};
  }
}

// The sender name already shows the system name, so the subject is the title only.
function emailSubject(title) {
  return String(title).replace(/[\r\n]+/g, ' ');
}

function isSmtpConfigured() {
  return Boolean(
    process.env.SMTP_HOST &&
      process.env.SMTP_PORT &&
      process.env.SMTP_USER &&
      process.env.SMTP_PASS &&
      process.env.SMTP_FROM
  );
}

function getFrontendUrl() {
  return process.env.FRONTEND_URL || "http://localhost:5173";
}

function getSmtpTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === "true",
      dnsTimeout: 5000,
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 12000,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });
  }

  return transporter;
}

// SMTP_FROM supplies the address. Older "Name <address>" values still work.
function senderAddress() {
  const value = String(process.env.SMTP_FROM || '').trim();
  return (value.match(/<([^<>]+)>\s*$/)?.[1] || value).trim();
}

async function sendMail({ to, subject, text, html, attachments }) {
  if (isGmailConfigured()) {
    return sendGmail({ brand: systemName, to, subject, text, html, attachments });
  }

  if (!isSmtpConfigured()) {
    if (process.env.NODE_ENV === "development") {
      console.warn("SMTP is not fully configured. Email was not sent.");
    }

    return {
      sent: false,
      skipped: true,
      reason: "SMTP_NOT_CONFIGURED"
    };
  }

  const result = await getSmtpTransporter().sendMail({
    from: { name: systemName, address: senderAddress() },
    to,
    subject,
    text,
    html,
    ...(attachments?.length ? { attachments } : {})
  });

  return {
    sent: true,
    messageId: result.messageId,
    accepted: result.accepted,
    rejected: result.rejected
  };
}

export function buildActivationLink(rawToken) {
  const encodedToken = encodeURIComponent(rawToken);
  return `${getFrontendUrl()}/activate?token=${encodedToken}`;
}

export function buildPasswordResetLink(rawToken) {
  const encodedToken = encodeURIComponent(rawToken);
  return `${getFrontendUrl()}/reset-password?token=${encodedToken}`;
}

export function buildEmailChangeVerificationLink(rawToken) {
  const encodedToken = encodeURIComponent(rawToken);
  return `${getFrontendUrl()}/verify-email-change?token=${encodedToken}`;
}

async function sendAccountEmail({ to, title, message, asset, note, actionUrl, actionLabel }) {
  const brand = systemName;
  const { imageUrl, attachments } = await emailIllustration(`account-${asset}.jpg`);
  return sendMail({ to, subject: emailSubject(title), attachments, ...buildIllustratedEmail({ title, brand, imageUrl,
    message: typeof message === 'function' ? message(brand) : message, note, actionUrl, actionLabel }) });
}

export function sendActivationEmail({ to, activationLink }) {
  return sendAccountEmail({ to, title: 'Welcome! Activate your account', asset: 'activation',
    message: brand => `Your ${brand} account is ready. Just click the button below to set your password, and you'll be all set to track your parcels.`,
    actionUrl: activationLink, actionLabel: 'Activate account',
    note: 'This activation link expires in 30 days. Not expecting this email? Please let your condominium management office know.' });
}

export async function sendPasswordResetEmail({ to, resetLink }) {
  const brand = systemName;
  const { imageUrl, attachments } = await emailIllustration('account-password-reset.jpg');
  return sendMail({ to, subject: emailSubject('Reset your password'), attachments,
    ...buildPasswordResetEmail(resetLink, { brand, imageUrl }) });
}

export async function sendAccountStatusEmail({ to, status }) {
  const result = await sendAccountEmail(status === 'ACTIVE' ? {
    to, title: 'Welcome back!', asset: 'reactivated',
    message: 'Good news! Your account has been reactivated. You can sign in again with your existing email address and password.',
    actionUrl: new URL('/login', getFrontendUrl()).href, actionLabel: 'Sign in',
    note: 'Have questions? Your condominium management office is happy to help.'
  } : {
    to, title: 'Your account has been deactivated', asset: 'deactivated',
    message: "Your account has been deactivated, so you won't be able to sign in for now. Your records are kept safely by the management office.",
    note: 'Have questions, or think this was a mistake? Please contact your condominium management office.'
  });
  if (result.sent && Array.isArray(result.accepted) && result.accepted.length === 0) {
    return { sent: false, failed: true, reason: 'RECIPIENT_NOT_ACCEPTED' };
  }
  return result;
}

export function sendEmailChangeVerificationEmail({ to, verificationLink, source = 'SELF' }) {
  if (source === 'MANAGEMENT') {
    return sendAccountEmail({ to, title: 'Confirm your new email address', asset: 'verify-email',
      message: brand => `Your condominium management office has asked to change the sign-in email for your ${brand} account to this address. Confirm it's yours to start using it.`,
      actionUrl: verificationLink, actionLabel: 'Verify email address',
      note: 'This verification link expires in 24 hours. Until you confirm, keep signing in with your current email address and password. Not expecting this email? Please contact your condominium management office.' });
  }
  return sendAccountEmail({ to, title: 'Verify your new email address', asset: 'verify-email',
    message: "Almost done! Just confirm this is your new email address and we'll update your account.",
    actionUrl: verificationLink, actionLabel: 'Verify email address',
    note: "This verification link expires in 30 minutes. Didn't ask for this change? No worries. Simply ignore this message, and your current email address will stay the same." });
}

// This notice never contains a verification link.
export function sendEmailChangeRequestedEmail({ to, maskedNewEmail, source }) {
  return sendAccountEmail({ to, title: 'Email change requested', asset: 'verify-email',
    message: brand => {
      const request = source === 'MANAGEMENT'
        ? `Your condominium management office has requested to change the sign-in email for your ${brand} account to ${maskedNewEmail}.`
        : `A change to the sign-in email for your ${brand} account was requested.`;
      return `${request} Keep using your current email and password until the new address is verified.`;
    },
    note: "If you weren't expecting this change, contact your condominium management office immediately." });
}

export async function sendNotificationEmail({ to, name, title, message, group, actionPath, actionLabel, required }) {
  if (!isSmtpConfigured() && !isGmailConfigured()) return sendMail({ to });
  const brand = systemName;
  const actionUrl = actionPath ? new URL(actionPath, getFrontendUrl()).href : undefined;
  const { imageUrl, attachments } = await emailIllustration(group ? `notice-${group}.jpg` : null);
  return sendMail({ to, subject: emailSubject(title), attachments,
    ...buildIllustratedEmail({ title, greeting: name ? `Hi ${name},` : 'Hi there,', message, brand,
      imageUrl,
      actionUrl, actionLabel,
      note: required ? 'If this was you, you can ignore this email.' : undefined }) });
}
