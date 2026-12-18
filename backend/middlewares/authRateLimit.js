const windowMs = 5 * 60_000;
const maxEntries = 20_000;

export function authRateLimit(limit) {
  const entries = new Map();
  return (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const now = Date.now();
    const key = req.ip || 'unknown';
    if (entries.size >= maxEntries) {
      for (const [ip, entry] of entries) if (entry.until <= now) entries.delete(ip);
      if (entries.size >= maxEntries && !entries.has(key)) {
        return res.status(429).json({ message: 'Demasiadas solicitudes. Intenta más tarde.' });
      }
    }
    let entry = entries.get(key);
    if (!entry || entry.until <= now) {
      entry = { count: 0, until: now + windowMs };
      entries.set(key, entry);
    }
    if (++entry.count > limit) {
      res.set('Retry-After', String(Math.ceil((entry.until - now) / 1000)));
      return res.status(429).json({ message: 'Demasiadas solicitudes. Intenta más tarde.' });
    }
    return next();
  };
}
