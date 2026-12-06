// Node only (B3 review F7): the client IP behind configured reverse proxies. Workers read CF-Connecting-IP
// instead (see app.ts); this file imports node:net and must never be bundled into the Worker.
import { isIP } from 'node:net';
import { ConfigError } from './config.ts';

/**
 * A canonical form of an IP address for comparison: brackets are dropped, IPv6 is compressed and lower-cased
 * (the WHATWG URL parser serializes it canonically), and an IPv4-mapped IPv6 address (`::ffff:192.0.2.1`,
 * as Node reports IPv4 peers on a dual-stack socket) becomes plain IPv4. The text is validated exactly as
 * supplied: a `%` anywhere (a zone index, or junk such as `192.0.2.1%bad`) makes it invalid. Returns `''`
 * for anything that isn't an IP address (B3 fix round 2 m7).
 */
export function normalizeIp(raw: string): string {
  let text = raw.trim();
  if (text.startsWith('[') && text.endsWith(']')) text = text.slice(1, -1);
  // node:net's isIP accepts IPv6 zone indexes (`fe80::1%eth0`); an exact address never has one.
  if (text.includes('%')) return '';
  const family = isIP(text);
  if (family === 4) return text;
  if (family !== 6) return '';
  const canonical = new URL(`http://[${text}]`).hostname.slice(1, -1);
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(canonical);
  if (mapped === null) return canonical;
  const high = Number.parseInt(mapped[1] ?? '0', 16);
  const low = Number.parseInt(mapped[2] ?? '0', 16);
  return [high >> 8, high & 0xff, low >> 8, low & 0xff].join('.');
}

/**
 * The socket's remote address, the one place a zone index is legitimate: Node reports a link-local IPv6
 * peer as `fe80::1%eth0`. The zone is dropped only when what precedes it is IPv6; `192.0.2.1%bad` stays
 * invalid. Returns `''` for anything else that isn't an IP address.
 */
export function normalizeSocketIp(raw: string): string {
  const text = raw.trim();
  const zone = text.indexOf('%');
  if (zone === -1) return normalizeIp(text);
  const address = text.slice(0, zone);
  return isIP(address) === 6 && zone < text.length - 1 ? normalizeIp(address) : '';
}

/**
 * Parses `TRUSTED_PROXIES`: a comma-separated list of the exact IP addresses of the reverse proxies in front
 * of this server (CIDR ranges are not supported). Unset or empty means no proxy is trusted and the socket
 * address is always the client. Each entry is validated exactly as supplied (no zone index); an invalid one
 * is a startup `ConfigError` that names the variable, never its value.
 */
export function parseTrustedProxies(raw: string | undefined): ReadonlySet<string> {
  const trusted = new Set<string>();
  for (const entry of (raw ?? '').split(',')) {
    if (entry.trim() === '') continue;
    const ip = normalizeIp(entry);
    if (ip === '') {
      throw new ConfigError(['TRUSTED_PROXIES must be a comma-separated list of IP addresses']);
    }
    trusted.add(ip);
  }
  return trusted;
}

/**
 * The client IP for rate limiting. A request from an untrusted peer is attributed to the socket address,
 * whatever headers it sends. From a trusted proxy, `X-Forwarded-For` is walked right to left (the end
 * nearest this server, which the proxies appended), skipping trusted proxies; the first other entry is the
 * client if it is a valid IP address. An invalid entry (validated exactly as supplied) stops the walk like
 * any untrusted hop, and the request is then attributed to the peer. Returns `''` if nothing is known.
 */
export function resolveClientIp(
  peer: string | undefined,
  forwardedFor: string | undefined,
  trusted: ReadonlySet<string>,
): string {
  const socket = peer === undefined ? '' : normalizeSocketIp(peer);
  if (!trusted.has(socket) || forwardedFor === undefined) return socket;
  const hops = forwardedFor.split(',').reverse();
  for (const hop of hops) {
    const ip = normalizeIp(hop);
    if (ip !== '' && trusted.has(ip)) continue;
    return ip === '' ? socket : ip;
  }
  return socket;
}
