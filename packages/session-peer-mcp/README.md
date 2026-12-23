# session-peer-mcp

Optional stdio tools for the matching TypeScript session-peer CLI. Install this
package with the exact core peer dependency shown in `package.json`. For a
source candidate, install the two reviewed tarballs in the same isolated npm
prefix. Installing the ordinary core alone does not load the MCP SDK.

Run `session-peer-mcp` to allow local Claude listing. Start it with
`--policy /absolute/path/policy.json` to select an explicit operator policy.
A missing or invalid selected file prevents startup. On POSIX the file must
be owned by the current user and cannot be writable by the group or others.
Keep it under directories you trust. On Windows protect the file with ACLs. The repository's
`session-peer-ts` plugin starts with the same local-list-only default.
A send-capable host configuration must explicitly supply the policy path.
Host permission prompts and SSH host trust still apply.

```json
{
  "schemaVersion": 1,
  "destinations": [
    { "id": "local", "transport": "local", "agents": ["claude"], "capabilities": ["list"] },
    { "id": "worker", "transport": "ssh", "host": "user@worker",
      "remotePlatform": "posix", "codexHome": "/absolute/codex/home",
      "agents": ["codex"], "capabilities": ["list", "send"] }
  ]
}
```

Set `remotePlatform` to `win32` for a Windows destination. Each Codex
destination needs a pinned absolute home on that destination. A Reply-To URI
can specify a target only when its transport, host, agent, and home match
the chosen policy destination. A Codex URI must include its home. Sends,
including dry-runs, need `send` permission. Listings select permitted agents
only. No supplied message or URI changes the policy or creates an outgoing
return route.

The server runs at most two concurrent operations, limits each worker result
to 512 KiB and uses a 110-second operation deadline. Each JSON line on stdin
can occupy up to 1 MiB including its newline, escaping and metadata.
Message text has a separate UTF-8 limit of 65,536 bytes for Claude and
32,768 bytes for Codex. A message over 65,536 bytes within the frame limit
returns `invalid_tool_arguments`. With capacity available, a permitted Codex
send above 32,768 bytes and within 65,536 bytes returns `invalid_message`.
Neither starts a worker or interrupts other calls.

A line that exceeds the transport limit or a broken pipe closes the server
with a nonzero exit. A local write cannot prove that a client read a response.
Treat any unanswered send as uncertain and check its outcome before taking
further action. Never resend automatically. The server ignores a repeated
request ID while the original response is outstanding. Cancelling an active
send does not undo it. If a send is still unanswered or was cancelled after
dispatch, the CLI warns on stderr and exits nonzero during shutdown.
The caller receives structured JSON and its text equivalent for completed calls.
A partial list preserves healthy rows within the result limit. On interruption after a possible
send, reconcile the unknown outcome without automatically resending.
Message text travels through the private worker stdin pipe. The core's
existing native adapters still apply, including the Codex queue argument.
Forced worker exit can leave cleanup unconfirmed. On Windows cooperative
cleanup covers known direct child handles. Closing a local SSH
connection does not establish that a remote process stopped.
