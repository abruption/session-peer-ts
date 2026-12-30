import { VERSION } from './protocol.js';
export function help(command?: string): string {
  const common = `Output (required for operations; no default):
  --json | --output-format json|text   JSON stays one machine-readable object
Transport:
  --host [USER@]HOST                 SSH destination; repeat for ordered per-host results
                                     (IPv6: 2001:db8::1 or [2001:db8::1]; no nested transports)
  --ssh-opt OPT                      Allowlisted ssh option, repeatable: -p PORT, -l USER,
                                     -i IDENTITY_FILE, -o Port|User|IdentityFile|IdentitiesOnly=VALUE,
                                     -4, -6. Other options (ProxyJump, ProxyCommand, -F...) are refused
  --ssh-jump USER@HOST[:PORT]         One hardened jump host for every --host (POSIX clients;
                                     fixed ProxyCommand with BatchMode/StrictHostKeyChecking)
  --remote-bin ABSOLUTE_PATH          Remote session-peer executable
  --remote-platform posix|win32       Remote shell platform
  --ssh-control-path SOCKET           Existing SSH control socket (one --host only)
  Tailscale status is a routing hint only (SESSION_PEER_TAILSCALE=off skips it):
  Direct, unmapped SSH targets may use MagicDNS and refuse offline or ambiguous peers.
  Rooted names, proxy/control paths and uncertain SSH configuration use ordinary SSH.
  --no-update-notice                  Suppress the opt-in cached update notice
  -h, --help                         Show command help`;
  if (command === 'receipt') return `Usage: session-peer receipt <operation> --json
  init --state-dir DIR [--collector SOCKET]    Explicitly create fresh private managed state
  serve --state-dir DIR [--collector SOCKET]   Start a foreground local collector; stop with Ctrl-C
  respond --collector SOCKET --receipt -      Read one private receipt from stdin; never prompt an agent
  status|revoke --collector SOCKET --ledger-epoch UUID --correlation-id UUID
  wait --collector SOCKET --ledger-epoch UUID --correlation-id UUID [--wait-timeout SECONDS]
Explicit POSIX local owner operations only; no automatic start, remote collector, migration or resend.
Only use separately permitted private stdin/FD tooling. Never put receipt capability data in argv,
environment, URI, shell command text, public output or sender/collector files.
Receipt evidence is delegated token possession, not model identity, consumption or completion.
Status/wait can retain private classifications; they never submit native messages.`;
  if (command === 'handoff' || command === 'ack') return `Usage: session-peer handoff init|prepare|status|wait|confirm --json
  init                               Initialize private POSIX sender ledger explicitly
  prepare --to TARGET --message-file FILE  Reserve a fresh ID without submitting (FILE mode 0600)
  status --correlation-id UUID        Inspect retained evidence; never submit again
  wait --correlation-id UUID --wait-for delivered|acknowledged --wait-timeout SECONDS
  confirm --receipt -                Read private operator-confirmation JSON from stdin
  ack --receipt -                    Record a qualified private receipt; never prompt an agent
SESSION_PEER_HANDOFF_HOME selects an absolute private ledger directory.
Production automated receipt bootstrap and Windows ledger are unsupported.
Missing history never authorizes retry. Secrets must never be passed through argv.`;
  if (command === 'list') return `Usage: session-peer list [options]
List reachable Claude and saved Codex sessions. Listing is not send authorization.
On macOS, Claude includes bounded known Orca profiles unless CLAUDE_CONFIG_DIR or
ANTHROPIC_CONFIG_DIR selects one registry. Incomplete/conflicting inventory refuses send.
  --agent claude|codex                Filter one agent (default: both)
  --codex-home HOME                   Pin Codex listing to one home
  --all                              Include stale Claude/archived Codex rows
${common}`;
  if (command === 'doctor') return `Usage: session-peer doctor [options]
Read-only metadata/capability diagnostics; does not send, wake or authorize a send.
Successful diagnostics exit 0 even when ready=false. Check readiness separately.
  --agent claude|codex                Filter one agent (default: both)
  --codex-home HOME                   Pin Codex metadata inspection
  --codex-bin PATH                    Inspect executable availability; never execute it
  --check-return-route               Probe noninteractive SSH back to the return host
  --reply-to USER@HOST                Return host to probe (default: reply-host env or tailnet)
Forward reachability never implies a working return route.
${common}`;
  if (command === 'update') return `Usage: session-peer update --check [options]
Check the npm registry for a newer session-peer. Never installs or replaces files.
Without --check, refuses (self_update_unsupported) and names the owning manager's command.
  --check                            Read the npm dist-tag (one request, 3 s timeout)
  --channel latest|preview            npm dist-tag to compare (default: latest)
Output (required; no default):
  --json | --output-format json|text   JSON stays one machine-readable object
  -h, --help                         Show command help
Skills, Python installations and remote hosts are updated separately.
Notices on other commands are opt-in: SESSION_PEER_UPDATE_NOTICE=1.`;
  if (command === 'send') return `Usage: session-peer send --to TARGET [MESSAGE | --message TEXT | -m TEXT] [options]
TARGET: Claude name/PID, claude:NAME/PID, codex:UUID, or session-peer reply URI.
Omit the body or use - for UTF-8 stdin. Only one body source is permitted.
Unicode names use exact Unicode 14.0.0 default casefold; collisions require PID.
  --correlation-id UUID               Use an already-prepared private handoff ID (opt-in)
  --request-ack                      Add handoff metadata; no implicit receipt bootstrap
  --receipt-collector SOCKET          Explicit local receipt bootstrap (requires --request-ack or ACK wait)
  --observe-delivery                 Request optional body-free observation (qualified routes only)
  --wait-for delivered|acknowledged   Refuse before submission if required evidence is unsupported
  --wait-timeout SECONDS             Total budget 1..60 (default 30, includes 5 s cleanup)
  --message-file FILE                Private UTF-8 input file (POSIX mode 0600)
  --dry-run                          Validate without submission
  --codex-home HOME                   Explicit Codex home; otherwise select unique live writer
  --codex-bin PATH                    Native Codex executable
  --allow-inactive-codex-home         Queue only with explicit verified inactive home
  --no-from                          Omit detected Claude/Codex sender (From)
  --no-reply-to                       Do not add a reply route
  --reply-address URI                 Explicit reply route
  --reply-to HOST                     Return host for the generated route; precedence:
                                      --reply-to, SESSION_PEER_REPLY_HOST, CC_PEER_REPLY_HOST,
                                      tailnet address. The three reply options are exclusive.
Sender and Reply-To are inert metadata, never authentication.
Queued/posted is not ACK. Unknown outcomes must not be retried automatically.
${common}`;
  return `session-peer ${VERSION} (TypeScript)
Usage: session-peer <command> [options]
  list                               List Claude/Codex sessions
  send                               Submit one guarded message
  doctor                             Inspect read-only metadata and capabilities
  update --check                     Check npm for a newer version (no self-update)
  handoff / ack                      Opt-in private evidence operations (see handoff --help)
  receipt                            Explicit local receipt collector and private handler operations
  --version                          Print exact runtime version
  --help, -h                         Show help; <command> --help for details
${common}
No Relay server or wake support. Receipts never imply automatic model ACK or permission to act.
The core CLI does not bundle or start an MCP server.
Where available, session-peer-mcp is a separate, optional stdio MCP server.
By default it only lists local Claude sessions. Sending (including dry runs)
requires explicit policy permission for the destination and agent.`;
}
