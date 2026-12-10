export const createRateLimit = ({ windowMs = 60_000, max = 60, message = "Too many requests. Try again shortly." } = {}) => {
  const attempts = new Map();
  const cleanup = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, data] of attempts) if (data.start < cutoff) attempts.delete(key);
  }, windowMs).unref();

  const middleware = (req, res, next) => {
    const key = req.ip || req.socket.remoteAddress || "unknown";
    const now = Date.now();
    let data = attempts.get(key);
    if (!data || now - data.start >= windowMs) data = { start: now, count: 0 };
    data.count += 1;
    attempts.set(key, data);
    res.setHeader("RateLimit-Limit", max);
    res.setHeader("RateLimit-Remaining", Math.max(0, max - data.count));
    if (data.count > max) return res.status(429).json({ success: false, message });
    return next();
  };
  middleware.close = () => clearInterval(cleanup);
  return middleware;
};
