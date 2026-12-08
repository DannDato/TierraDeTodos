import { isIP } from 'node:net';

const hostname = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.?$/i;

export function normalizeMinecraftServerAddress(value) {
  if (typeof value !== 'string') throw new Error('La dirección del servidor debe ser texto.');
  const input = value.trim().toLowerCase();
  if (!input) return null;
  if (input.length > 255) throw new Error('La dirección del servidor excede los 255 caracteres.');
  if (isIP(input) === 6) return '[' + input + ']';

  const match = /^(\[[0-9a-f:.]+\]|[^:\[\]]+)(?::(\d{1,5}))?$/.exec(input);
  const host = match?.[1];
  const port = match?.[2];
  const validHost = host && (host.startsWith('[')
    ? isIP(host.slice(1, -1)) === 6
    : isIP(host) === 4 || (hostname.test(host) && !/^\d+(?:\.\d+){3}\.?$/.test(host)));
  if (!validHost || (port !== undefined && (Number(port) < 1 || Number(port) > 65535))) {
    throw new Error('Usa un dominio o una IP, con puerto opcional entre 1 y 65535.');
  }
  return port === undefined ? host : host + ':' + Number(port);
}
