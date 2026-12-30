// Sender context, Tailscale routing hints and the opt-in return-route probe.
// Everything here is metadata: none of it authenticates a peer or authorizes a send.
import { isIP, isIPv6 } from 'node:net';
import { hostname, userInfo } from 'node:os';
import { isAbsolute } from 'node:path';
import { casefold } from './casefold.js';
import { canonical, claude, Refusal } from './discovery.js';
import { executable, run } from './process.js';
import { host, reply } from './protocol.js';
import { sshConfig } from './ssh.js';
import { uuid } from './writer.js';

export type Sender = { agent: 'claude' | 'codex'; id: string; codexHome?: string };
type Node = Record<string, unknown>;
export type Tailnet = { magicDNS: boolean; suffix?: string; self?: Node; nodes: Node[] };

// Claude Code exports its own inbox path to child processes; Codex exports its
// thread UUID. Both together (a nested agent) or a non-unique match is
// ambiguous, so no identity is claimed.
export function sender(): Sender | undefined {
  const socket = process.env.CLAUDE_CODE_MESSAGING_SOCKET ?? '';
  let claudeSender: Sender | undefined, claudeClaimed = false;
  if (socket) {
    claudeClaimed = true;
    const pid = /(\d+)\.sock$/.exec(socket)?.[1];
    let rows: Record<string, unknown>[] = [];
    try {
      const found = claude(true) as { sessions: Record<string, unknown>[]; discovery: { claude: { status: string } } };
      if (found.discovery.claude.status === 'ok') rows = found.sessions;
    } catch { rows = []; }
    const matches = rows.filter(row => row.alive === true && (pid !== undefined ? row.pid === Number(pid) : row.socket === socket));
    if (matches.length === 1) {
      const row = matches[0]!, name = typeof row.name === 'string' ? row.name : '';
      // A name is a reply target only if it is printable, cannot be read as a PID
      // or agent prefix, and is unique by casefold; otherwise the PID is used.
      const unique = name && !/[\x00-\x1f\x7f-\x9f\u2028\u2029:]/.test(name) && !/^\d+$/.test(name) && name.length <= 256 &&
        rows.filter(other => other.alive === true && typeof other.name === 'string' && casefold(other.name) === casefold(name)).length === 1;
      claudeSender = { agent: 'claude', id: unique ? name : String(row.pid) };
    }
  }
  const thread = process.env.CODEX_THREAD_ID || process.env.CODEX_SESSION_ID || '';
  const conflicting = !!process.env.CODEX_THREAD_ID && !!process.env.CODEX_SESSION_ID && process.env.CODEX_THREAD_ID.toLowerCase() !== process.env.CODEX_SESSION_ID.toLowerCase();
  if (thread && (claudeClaimed || conflicting)) return undefined;
  if (claudeSender) return claudeSender;
  if (!thread || !uuid(thread)) return undefined;
  const result: Sender = { agent: 'codex', id: thread.toLowerCase() };
  const home = process.env.CODEX_HOME;
  if (home && isAbsolute(home)) { try { result.codexHome = canonical(home); } catch { /* Omit an unresolvable home. */ } }
  return result;
}

const lower = (value: unknown) => typeof value === 'string' ? value.replace(/\.$/, '').toLowerCase() : '';
function dnsName(value: unknown): string {
  const name = lower(value);
  return name.length <= 253 && name.includes('.') && !isIP(name) &&
    name.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ? name : '';
}
function names(node: Node, status: Tailnet, veto = false): Set<string> {
  const result = new Set<string>(), dns = dnsName(node.DNSName);
  if (dns && !unsafeReturnHost(dns)) {
    result.add(dns);
    // Only the current tailnet's DNS namespace supplies short names. Older
    // status documents may provide the suffix only through the self FQDN.
    const suffix = status.suffix ?? dnsName(status.self?.DNSName).split('.').slice(1).join('.');
    const short = dns.split('.')[0]!;
    // Uncertain sharing can veto a route, but only an unshared node can select it.
    const unshared = veto ? node.ShareeNode !== true : node.ShareeNode === undefined || node.ShareeNode === false;
    if (suffix && unshared &&
        dns.slice(dns.indexOf('.') + 1) === suffix && !unsafeReturnHost(short))
      result.add(short);
  }
  if (Array.isArray(node.TailscaleIPs)) for (const address of node.TailscaleIPs)
    if (typeof address === 'string') {
      const key = nameKey(address);
      if (tailnetIPv4(address) || (isIPv6(address) && key.startsWith('fd7a:115c:a1e0:') && !address.includes('%'))) result.add(key);
    }
  return result;
}
// `tailscale status --json` is only a routing hint. Absent, stopped, slow or
// malformed status means ordinary SSH. SESSION_PEER_TAILSCALE=off skips it.
export async function tailnet(): Promise<Tailnet | undefined> {
  if (process.env.SESSION_PEER_TAILSCALE === 'off') return undefined;
  const candidates: string[] = [];
  // The macOS app bundle is a fallback only when no CLI is on PATH.
  try { candidates.push(executable('tailscale')); }
  catch { if (process.platform === 'darwin') candidates.push('/Applications/Tailscale.app/Contents/MacOS/Tailscale'); }
  for (const binary of candidates) {
    const done = await run(binary, ['status', '--json'], { timeout: 3000, limit: 8 * 1024 * 1024 });
    if (!done.spawned || done.interrupted || done.code !== 0) continue;
    let status: Node;
    try { status = JSON.parse(done.stdout); } catch { continue; }
    if (!status || typeof status !== 'object' || status.BackendState !== 'Running') continue;
    const tailnetInfo = status.CurrentTailnet as Node | undefined;
    const self = status.Self && typeof status.Self === 'object' ? status.Self as Node : undefined;
    const peers = status.Peer && typeof status.Peer === 'object' ? Object.values(status.Peer as Node).filter(p => p && typeof p === 'object') as Node[] : [];
    const suffix = dnsName(tailnetInfo?.MagicDNSSuffix) || dnsName(status.MagicDNSSuffix);
    return { magicDNS: tailnetInfo?.MagicDNSEnabled === true, ...(self ? { self } : {}),
      ...(suffix ? { suffix } : {}), nodes: [...(self ? [self] : []), ...peers] };
  }
  return undefined;
}
const split = (destination: string) => {
  const at = destination.lastIndexOf('@');
  return { user: at < 0 ? '' : destination.slice(0, at), name: destination.slice(at + 1) };
};
export type Route = { canonical: string; hostName?: string; hostKeyAlias?: string };
export function hasTailnetCandidate(destination: string, status?: Tailnet): boolean {
  const name = split(destination).name;
  return !name.endsWith('.') && !unsafeReturnHost(name) && (status?.nodes.some(node => names(node, status).has(nameKey(name))) ?? false);
}
export function sameSshHost(destination: string, configured?: string): boolean {
  // A trailing dot can suppress DNS search suffixes. Keep that distinction.
  return !!configured && configured.toLowerCase() === split(destination).name.toLowerCase();
}
// Resolve a known tailnet node to its MagicDNS name. The requested alias stays
// the SSH destination (keeping Host/User/Port/IdentityFile config); HostName
// connects to the verified name and HostKeyAlias keeps the original known_hosts
// key unless ssh_config already sets one (decided by the caller from ssh -G).
// Exact states only: Online === true resolves, Online === false refuses, and any
// other value is ordinary SSH. Without MagicDNS a known-offline peer is still
// refused, but nothing is canonicalized because the DNS name may not resolve.
export function route(destination: string, status?: Tailnet): Route {
  const { user, name } = split(destination);
  if (!status || name.endsWith('.') || unsafeReturnHost(name)) return { canonical: destination };
  const lookup = nameKey(name), matches = status.nodes.filter(node => names(node, status).has(lookup));
  if (!matches.length) return { canonical: destination };
  // A status document with more than one matching record cannot prove a unique destination.
  if (matches.length !== 1) throw new Refusal('tailscale_destination_ambiguous', 1);
  const node = matches[0]!, dns = dnsName(node.DNSName);
  if (node.Online === false) throw new Refusal('tailscale_peer_offline', 1);
  if (node.Online !== true || !status.magicDNS || !dns || unsafeReturnHost(dns)) return { canonical: destination };
  if (status.nodes.some(other => other !== node && dnsName(other.DNSName) === dns))
    throw new Refusal('tailscale_destination_ambiguous', 1);
  const resolved = user ? `${user}@${dns}` : dns;
  return resolved === destination ? { canonical: resolved } : { canonical: resolved, hostName: dns, hostKeyAlias: name };
}
// A loopback name always means the machine that evaluates it. Sent to another
// machine as a return host, it would name the receiver, not the origin.
// Two deliberately separate predicates. Non-canonical numeric host names
// (leading zeros, fewer than four parts, hex/octal, single integers, overflow)
// mean different addresses on different resolvers, so they are never guessed:
// they always fail closed for a return host and never count as local.
const OCTET = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const canonicalIPv4 = (name: string) => new RegExp(`^${OCTET}(?:\\.${OCTET}){3}$`).test(name) ? name.split('.').map(Number) : undefined;
const tailnetIPv4 = (name: string) => {
  const parts = canonicalIPv4(name);
  return !!parts && parts[0] === 100 && parts[1]! >= 64 && parts[1]! < 128;
};
const numericLike = (name: string) => /^(?:0x[0-9a-f]*|\d+)(?:\.(?:0x[0-9a-f]*|\d+))*$/.test(name);
// Canonical IPv6 text, or undefined for anything that is not an IPv6 literal.
function ipv6(name: string): string | undefined {
  const literal = name.startsWith('[') && name.endsWith(']') ? name.slice(1, -1) : name;
  return literal.includes(':') && !literal.includes('%') && isIPv6(literal) ? new URL(`http://[${literal}]`).hostname.slice(1, -1) : undefined;
}
// Normalize equivalent IPv6 literals only for comparisons, keeping the requested SSH name.
function nameKey(name: string): string { return ipv6(name) ?? lower(name); }
const mapped = (canonical: string) => {
  const match = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(canonical);
  return match ? [parseInt(match[1]!, 16) >> 8, parseInt(match[1]!, 16) & 255, parseInt(match[2]!, 16) >> 8, parseInt(match[2]!, 16) & 255] : undefined;
};
const loopbackOctets = (octets?: number[]) => !!octets && (octets[0] === 127 || octets[0] === 0);
// Conservative: refuse anything that might name the machine evaluating it.
// Used only to refuse return/reply hosts that would point at a receiver.
export function unsafeReturnHost(destination: string): boolean {
  const name = lower(split(destination).name);
  if (name === 'localhost' || name.endsWith('.localhost')) return true;
  const v6 = ipv6(name);
  if (v6 !== undefined) return v6 === '::1' || v6 === '::' || loopbackOctets(mapped(v6)) || /^::(?:[0-9a-f]{1,4}:)?[0-9a-f]{1,4}$/.test(v6);
  const v4 = canonicalIPv4(name);
  return v4 ? loopbackOctets(v4) : numericLike(name);
}
// Strict: only exact, canonical spellings of this machine's loopback may
// normalize a route to local delivery. IPv4-compatible IPv6 (RFC 4291
// section 2.5.5.1, deprecated) and non-canonical numerics never qualify.
export function localName(destination: string): boolean {
  const name = lower(split(destination).name);
  if (name === 'localhost') return true;
  const v6 = ipv6(name);
  if (v6 !== undefined) return v6 === '::1' || mapped(v6)?.[0] === 127;
  return canonicalIPv4(name)?.[0] === 127;
}
// Whether a host name (any user) may name this machine: a known self name or an
// unprovable numeric form. Known names are only the exact OS host name and the
// Tailscale self names/addresses; other DNS or LAN aliases are not detected.
// Conservative, for the receiver side of a return-route probe; independent of
// the login user's name.
export function namesThisMachine(destination: string, status?: Tailnet): boolean {
  const raw = split(destination).name;
  if (raw.includes('%')) return true;
  const name = nameKey(raw);
  if (unsafeReturnHost(name) || name === lower(hostname())) return true;
  // A possible self name can veto a reverse probe, never select a route.
  if (!status?.self) return false;
  if (names(status.self, status, true).has(name) || lower(status.self.HostName) === name) return true;
  // Any known self address can veto a probe, including addresses outside the hint ranges.
  const addressKey = (address: string) => {
    const key = nameKey(address.split('%', 1)[0]!);
    return mapped(key)?.join('.') ?? key;
  };
  const addresses = status.self.TailscaleIPs, requested = addressKey(raw);
  return Array.isArray(addresses) && addresses.some(address =>
    typeof address === 'string' && isIP(address) && addressKey(address) === requested);
}
export function localUser(): string | undefined {
  try { const name = userInfo().username; return /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(name) ? name : undefined; } catch { return undefined; }
}
// Same machine only when the destination names this OS user explicitly and a
// local name; a missing or different user stays an SSH route.
export function isSelf(destination: string, status?: Tailnet): boolean {
  const { user, name } = split(destination);
  if (!user || user !== localUser()) return false;
  const plain = nameKey(name);
  if (numericLike(plain) && !canonicalIPv4(plain)) return false;
  // Explicit DNS roots stay on SSH, including rooted short names.
  if (name.endsWith('.')) return false;
  if (localName(destination)) return true;
  if (unsafeReturnHost(name)) return false;
  const self = status?.self;
  if (status && status.nodes.some(node => node !== self && names(node, status, true).has(plain))) return false;
  if (plain === lower(hostname())) return true;
  return !!status && !!self && names(self, status).has(plain);
}
// Do not convert an SSH alias mapped to another destination into local input.
export async function localRoute(destination: string, status?: Tailnet): Promise<boolean> {
  if (!isSelf(destination, status)) return false;
  let ssh: string;
  try { ssh = executable('ssh'); }
  catch (error) { return error instanceof Refusal && error.code === 'executable_unavailable'; }
  try {
    const config = await sshConfig(ssh, destination, { args: [] }, true);
    return sameSshHost(destination, config.hostName) && !config.indirect && config.port === '22';
  } catch { return false; }
}
// This machine's tailnet address: MagicDNS name, else a 100.64.0.0/10 IPv4.
export function detectedHost(status?: Tailnet): string | undefined {
  if (!status?.self) return undefined;
  const dns = dnsName(status.self.DNSName);
  if (dns && status.magicDNS && !unsafeReturnHost(dns)) return dns;
  const addresses = Array.isArray(status.self.TailscaleIPs) ? status.self.TailscaleIPs : [];
  return addresses.find((item): item is string => typeof item === 'string' && tailnetIPv4(item));
}
export function configuredHost(explicit?: string): string | undefined {
  return explicit || process.env.SESSION_PEER_REPLY_HOST || process.env.CC_PEER_REPLY_HOST || undefined;
}
// Qualify a return host with this user, then validate it as an SSH destination.
export function returnHost(value: string): string {
  const user = localUser();
  const qualified = value.includes('@') ? value : user ? `${user}@${value}` : value;
  try { return host(qualified); } catch { throw new Refusal('invalid_reply_host'); }
}
// Build a structured URI and accept it only if the parser accepts it back.
export function replyUri(identity: Sender, destination?: string): string {
  const fields = new URLSearchParams([['agent', identity.agent], ['session', identity.id], ['transport', destination ? 'ssh' : 'local'],
    ...(destination ? [['host', destination]] : []), ...(identity.codexHome ? [['codexHome', identity.codexHome]] : [])]);
  const uri = `session-peer://v1/reply?${fields}`;
  reply(uri);
  return uri;
}

// Reverse SSH reachability from this machine: fixed `exit 0` command, no prompts,
// no host-key changes, no stderr in the result, and no retry.
const PROBE = ['-T', '-o', 'BatchMode=yes', '-o', 'PasswordAuthentication=no', '-o', 'KbdInteractiveAuthentication=no',
  '-o', 'NumberOfPasswordPrompts=0', '-o', 'StrictHostKeyChecking=yes', '-o', 'UpdateHostKeys=no', '-o', 'ConnectTimeout=5',
  '-o', 'ConnectionAttempts=1', '-o', 'ControlMaster=no', '-o', 'ControlPath=none'];
// `remote`: the probe runs on a receiver for another origin. A name for the
// receiver itself (loopback, its host name or tailnet self) cannot verify the
// origin, so it fails instead of normalizing to a local route.
export async function probeReturnRoute(destination: string | undefined, status?: Tailnet, remote = false): Promise<Record<string, unknown>> {
  if (!destination) return { status: 'failed', transport: 'ssh', host: null, reason: 'return_host_unavailable' };
  if (remote && namesThisMachine(destination, status))
    return { status: 'failed', transport: 'ssh', host: destination, reason: 'return_host_is_receiver' };
  if (await localRoute(destination, status)) return { status: 'verified', transport: 'local', host: hostname(), reason: 'self_route_normalized' };
  let ssh: string;
  try { ssh = executable('ssh'); } catch { return { status: 'failed', transport: 'ssh', host: destination, reason: 'ssh_executable_missing' }; }
  const config = await sshConfig(ssh, destination, { args: PROBE }, remote);
  if (remote) {
    if (!config.hostName) return { status: 'failed', transport: 'ssh', host: destination, reason: 'transport_failed', ...config.user };
    if (namesThisMachine(config.hostName, status))
      return { status: 'failed', transport: 'ssh', host: destination, reason: 'return_host_is_receiver' };
  }
  const user = config.user;
  // `exit 0` is a no-op in POSIX shells, cmd.exe and PowerShell alike.
  const done = await run(ssh, [...PROBE, '--', destination, 'exit 0'], { timeout: 8000 });
  const result = (status: string, reason: string) => ({ status, transport: 'ssh', host: destination, reason, ...user });
  if (done.interrupted && done.spawned) return result('failed', 'timeout');
  if (!done.spawned) return result('failed', 'transport_failed');
  if (done.code === 0) return result('verified', 'ssh_command_succeeded');
  const detail = done.stderr;
  if (/permission denied|authentication failed|no supported authentication methods|too many authentication failures/i.test(detail)) return result('failed', 'authentication_failed');
  if (/host key verification failed|remote host identification has changed|offending key in|known_hosts|no [^\n]*host key is known/i.test(detail)) return result('failed', 'host_key_failed');
  if (/timed out|connect timeout/i.test(detail)) return result('failed', 'timeout');
  return result('failed', done.code === 255 ? 'transport_failed' : 'remote_command_failed');
}
