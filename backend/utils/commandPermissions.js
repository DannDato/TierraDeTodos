export function parseCommandPermissions(value) {
  let parsed = value;
  if (typeof value === 'string') {
    try { parsed = JSON.parse(value); } catch { return null; }
  }
  if (!Array.isArray(parsed) || parsed.some(key => typeof key !== 'string' || !key.trim())) return null;
  return [...new Set(parsed.map(key => key.trim()))];
}
