const socialKeys = ['website', 'youtube', 'discord', 'instagram', 'x', 'twitch'];

export function normalizeSocialLinks(value, strict = true) {
  let source = value;
  if (typeof source === 'string') {
    try { source = JSON.parse(source); } catch { source = null; }
  }
  if (!source || typeof source !== 'object' || Array.isArray(source)) return strict ? null : {};
  const links = {};
  for (const key of socialKeys) {
    const raw = source[key] ?? '';
    const link = typeof raw === 'string' ? raw.trim() : null;
    const url = link && link.length <= 2048 ? URL.parse(link) : null;
    if (link !== '' && (!url || !['https:', 'http:'].includes(url.protocol) || url.username || url.password)) {
      if (strict) return null;
      links[key] = '';
    } else {
      links[key] = link;
    }
  }
  return links;
}

export function validSystemValue(key, type, value) {
  if (value === undefined || value === null) return false;
  if (key === 'links.social') return type === 'json' && normalizeSocialLinks(value) !== null;
  if (key === 'features.auth') return type === 'json' && typeof value === 'object' && !Array.isArray(value) &&
    typeof value.loginEnabled === 'boolean' && typeof value.registerEnabled === 'boolean';
  if (key === 'features.home') return type === 'json' && typeof value === 'object' && !Array.isArray(value) &&
    typeof value.showSections === 'boolean';
  if (type === 'json') return true;
  if (type === 'array') return Array.isArray(value);
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
  return typeof value === type;
}
