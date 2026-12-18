export function createEmailChangeLimiter({ now = Date.now, maximum = 5, windowMs = 5 * 60_000 } = {}) {
  const windows = new Map();
  return (req, res, next) => {
    if (typeof req.body?.currentPassword !== "string" || !req.body.currentPassword.trim()) return next();

    const timestamp = now();
    for (const [id, window] of windows) if (timestamp >= window.expiresAt) windows.delete(id);

    const id = req.user.user_id;
    if (!windows.has(id)) {
      if (windows.size >= 2000) return res.status(503).json({ message: "Email verification is busy. Please try again shortly." });
      windows.set(id, { expiresAt: timestamp + windowMs, count: 0 });
    }
    const window = windows.get(id);
    if (window.count >= maximum) {
      const retryAfter = Math.ceil((window.expiresAt - timestamp) / 1000);
      return res.set("Retry-After", String(retryAfter)).status(429).json({
        message: "Too many email change attempts. Please wait a few minutes and try again."
      });
    }

    window.count++;
    return next();
  };
}
