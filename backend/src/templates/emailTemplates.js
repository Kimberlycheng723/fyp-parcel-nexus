import { randomUUID } from 'node:crypto';

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

// The illustration is optional when no public HTTPS image host is configured.
export function buildIllustratedEmail({ title, greeting, message, actionUrl, actionLabel, note, brand, imageUrl }) {
  const hasAction = !!(actionUrl && actionLabel);
  const image = imageUrl ? `<img src="${escapeHtml(imageUrl)}" width="400" alt="" style="display: block; width: 100%; max-width: 400px; height: auto; margin: 0 auto; border: 0;">` : '';
  const safeTitle = escapeHtml(title);

  return {
    text: [title, greeting, message,
      hasAction && `${actionLabel}: ${actionUrl}`, note, brand].filter(Boolean).join('\n\n'),
    // Table layout and inline styles keep the email usable without web CSS support.
    html: `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${safeTitle}</title>
    <style>
      @media only screen and (max-width: 620px) {
        .email-outer { padding: 24px 12px !important; }
        .email-content { padding: 24px 22px 32px !important; }
        .email-title { font-size: 28px !important; line-height: 36px !important; }
        .email-button { padding: 18px 12px !important; }
      }
    </style>
  </head>
  <body style="margin: 0; padding: 0; background-color: #EFF6FF; color: #111b43; font-family: Arial, Helvetica, sans-serif; -webkit-text-size-adjust: 100%;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#EFF6FF" style="width: 100%; background-color: #EFF6FF;">
      <tr>
        <td class="email-outer" align="center" style="padding: 56px 24px;">
          <!--[if mso]><table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#ffffff" style="width: 100%; max-width: 600px; background-color: #ffffff; border-radius: 20px;">
            <tr>
              <td class="email-content" align="center" style="padding: 36px 44px 44px;">
                ${imageUrl ? (hasAction
                  // A linked picture opens the same page as the button, and Gmail does not show its download button.
                  ? `<a href="${escapeHtml(actionUrl)}" style="display: block; text-decoration: none;">${image}</a>` : image) : ''}
                <h1 class="email-title" style="margin: 22px 0 28px; color: #111b43; font-family: Arial, Helvetica, sans-serif; font-size: 34px; line-height: 42px; font-weight: 700; letter-spacing: 0;">${safeTitle}</h1>
                ${greeting ? `<p style="margin: 0 0 16px; font-size: 22px; line-height: 30px; font-weight: 700;">${escapeHtml(greeting)}</p>` : ''}
                <p style="margin: 0; color: #505a76; font-size: 17px; line-height: 28px;">${escapeHtml(message)}</p>
                ${hasAction ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width: 100%; margin-top: 32px;">
                  <tr>
                    <td align="center">
                      <table role="presentation" width="340" cellspacing="0" cellpadding="0" border="0" style="width: 100%; max-width: 340px;">
                        <tr>
                          <td align="center" bgcolor="#2563EB" style="background-color: #2563EB; border-radius: 10px; mso-padding-alt: 20px 24px;">
                            <a class="email-button" href="${escapeHtml(actionUrl)}" style="display: block; padding: 20px 24px; color: #ffffff; font-size: 19px; line-height: 26px; font-weight: 700; text-decoration: none; border-radius: 10px;">${escapeHtml(actionLabel)}</a>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>` : ''}
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width: 100%; margin-top: 34px;">
                  <tr>
                    <td style="padding-top: 26px; border-top: 1px solid #e1e5f3;">
                      ${[note, brand].filter(Boolean).map(value => `<p style="margin: 0 0 8px; color: #69738e; font-size: 15px; line-height: 25px;">${escapeHtml(value)}</p>`).join('')}
                      <!-- A hidden reference that differs in every email, so Gmail does not fold the footer behind "..." -->
                      <span style="display: none !important; mso-hide: all; font-size: 1px; line-height: 1px; max-height: 0; max-width: 0; opacity: 0; overflow: hidden; color: #ffffff;">${randomUUID()}</span>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
          <!--[if mso]></td></tr></table><![endif]-->
        </td>
      </tr>
    </table>
  </body>
</html>`
  };
}

export function buildPasswordResetEmail(resetLink, options = {}) {
  return buildIllustratedEmail({ ...options, title: 'Reset your password', greeting: 'Hey there,',
    message: "Let’s get your password reset! Simply click the button below to choose a new password.",
    actionUrl: resetLink, actionLabel: 'Reset your password',
    note: 'This reset link expires in 15 minutes. If you did not request a password change, no worries. Simply ignore this message.' });
}
