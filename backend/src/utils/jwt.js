import jwt from "jsonwebtoken";
import { randomUUID } from 'node:crypto';

// "Remember me" keeps a device signed in for 14 days; otherwise the sign-in lasts 12 hours.
// Keep the remembered lifetime under about 24 days: the browser sign-out timer cannot wait longer.
const REMEMBERED_ACCESS_TOKEN_EXPIRES_IN = "14d";
const ACCESS_TOKEN_EXPIRES_IN = "12h";
const EMAIL_CHANGE_TOKEN_EXPIRES_IN = "30m";

function getAccessTokenSecret() {
  if (!process.env.JWT_ACCESS_SECRET) {
    throw new Error("JWT_ACCESS_SECRET is not configured");
  }

  return process.env.JWT_ACCESS_SECRET;
}

export function signAccessToken(user, { remember = false } = {}) {
  return jwt.sign(
    {
      sub: user.user_id,
      email: user.email,
      role: user.role,
      ver: user.session_version || 0,
      jti: randomUUID()
    },
    getAccessTokenSecret(),
    {
      expiresIn: remember ? REMEMBERED_ACCESS_TOKEN_EXPIRES_IN : ACCESS_TOKEN_EXPIRES_IN
    }
  );
}

export function verifyAccessToken(token) {
  return jwt.verify(token, getAccessTokenSecret());
}

export function signEmailChangeToken({ userId, email }) {
  return jwt.sign(
    {
      sub: userId,
      email,
      purpose: "email_change"
    },
    getAccessTokenSecret(),
    {
      expiresIn: EMAIL_CHANGE_TOKEN_EXPIRES_IN
    }
  );
}

export function verifyEmailChangeToken(token) {
  const payload = jwt.verify(token, getAccessTokenSecret());

  if (payload.purpose !== "email_change") {
    throw new Error("Invalid email change token purpose");
  }

  return payload;
}
