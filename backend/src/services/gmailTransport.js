import nodemailer from "nodemailer";

const composer = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "windows" });

function config() {
  const { GMAIL_CLIENT_ID: clientId, GMAIL_CLIENT_SECRET: clientSecret,
    GMAIL_REFRESH_TOKEN: refreshToken, GMAIL_FROM: from } = process.env;
  return clientId && clientSecret && refreshToken && from
    ? { clientId, clientSecret, refreshToken, from } : null;
}

export function isGmailConfigured() {
  return Boolean(config());
}

function providerError(status, tokenRequest = false) {
  const error = new Error("Gmail API request failed.");
  error.responseCode = status;
  if (status === 401 || status === 403 || (tokenRequest && status === 400)) error.code = "EAUTH";
  return error;
}

export async function sendGmail({ brand, to, subject, text, html, attachments }) {
  const { clientId, clientSecret, refreshToken, from } = config();
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token"
    }),
    signal: AbortSignal.timeout(5000)
  });
  if (!tokenResponse.ok) {
    const { error: reason } = await tokenResponse.json().catch(() => ({}));
    const knownReasons = ['invalid_client', 'invalid_grant', 'unauthorized_client', 'invalid_scope'];
    console.warn(`Gmail token refresh failed: HTTP ${tokenResponse.status} (${knownReasons.includes(reason) ? reason : 'unknown'}).`);
    throw providerError(tokenResponse.status, true);
  }
  const { access_token: token } = await tokenResponse.json();
  if (!token) throw providerError(401, true);

  const { message } = await composer.sendMail({
    from: { name: brand, address: from }, to, subject, text, html, attachments
  });
  const sendResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw: message.toString("base64url") }),
    signal: AbortSignal.timeout(8000)
  });
  if (!sendResponse.ok) {
    const reason = (await sendResponse.json().catch(() => ({}))).error?.status;
    const knownReasons = ['UNAUTHENTICATED', 'PERMISSION_DENIED', 'RESOURCE_EXHAUSTED', 'INVALID_ARGUMENT'];
    console.warn(`Gmail send failed: HTTP ${sendResponse.status} (${knownReasons.includes(reason) ? reason : 'unknown'}).`);
    throw providerError(sendResponse.status);
  }
  const { id } = await sendResponse.json();
  return id ? { sent: true, messageId: id, accepted: [to], rejected: [] } : { sent: false };
}
