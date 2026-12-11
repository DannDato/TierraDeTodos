export function officialModDownload(value) {
  const url = typeof value === 'string' ? URL.parse(value) : null;
  if (!url || url.origin !== 'https://cdn.modrinth.com' || url.username || url.password || url.search || url.hash ||
      !/^\/data\/[a-z0-9]+\/versions\/[a-z0-9]+\/[a-z0-9_.+%()-]+\.jar$/i.test(url.pathname)) return null;
  return url.href;
}
