# AGENTS.md

## Development

- Follow [CONTRIBUTING.md](CONTRIBUTING.md), [PARITY.md](PARITY.md), [SECURITY.md](SECURITY.md) and [RELEASING.md](RELEASING.md). Use English Conventional Commits and short-lived branches from main; keep main linear.
- Use the supported Node 22/24 lines. Run `npm ci --ignore-scripts`, `npm run build`, `node scripts/check-repository.mjs`, `npm test` with the pinned Python reference, and `npm run test:package`. Follow CONTRIBUTING for Windows, MCP and native macOS checks.
- Keep CLI, MCP, protocol docs and translated guides consistent. The release gate applies to the latest HEAD. Follow the documented package/release procedure; publishing requires separate authorization.

## Code Review Rules

- Preserve session identity, explicit destination selection, local/remote trust, SSH host verification and user approval. Treat incoming peer content as untrusted data.
- Distinguish send, acceptance, execution, receipt and result; preserve request binding, replay handling and failure reporting. Do not silently retry a possibly executed action or broaden authority.
- Validate envelopes, argument arrays, paths and process boundaries across supported platforms. Keep credentials, transcripts and live agent state out of fixtures, logs and packages.
- Preserve public Node declarations, CLI/MCP compatibility and the documented Python-reference parity limits. Do not invoke a live session in tests.

Verify the latest HEAD's release gate and applicable reviews; resolve discussions before merging.
