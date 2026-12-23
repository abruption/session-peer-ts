# Contributing

This repository follows the PR-based workflow of
[session-peer](https://github.com/abruption/session-peer), adapted for Node.

## Branches and commits

- `main` is the integration branch. All changes go through a short-lived branch
  and PR: `feat/<issue>-topic`, `fix/<issue>-topic`, `docs/topic`,
  `chore/topic`, or `release/<version>` for release preparation.
- No permanent develop branch. Create `release/X.Y.x` maintenance branches only
  when a supported backport line is explicitly approved; do not copy Python's
  `release/0.9.x` or merge it into this repository.
- New local worktrees belong under `.worktree/`. Preserve unrelated dirty work.
- English Conventional Commit titles: `feat:`, `fix:`, `docs:`, `chore:`,
  `refactor:`, `test:`, `perf:`, `ci:`, `build:` or `revert:` (optional scope).
- Prefer squash merge with a Conventional Commit PR title. Rebase merge is
  allowed only for a clean conventional history. Protected main requires linear
  history, so do not create merge commits on main. Never force-push or delete main.
- Update the PR branch against main, rerun checks and resolve discussions before
  merging. Main requires the latest aggregate `release gate`. A green old SHA is
  not sufficient. Reviews are encouraged; the reference repo requires a PR but
  zero mandatory approving reviews, which is retained here for solo maintenance.
- Remote branches are cleaned manually after verifying merge and preserving any
  unmerged work; automatic branch deletion remains off, matching the reference.

## Local verification

```sh
npm ci --ignore-scripts
npm run build
node scripts/check-repository.mjs
SESSION_PEER_PYTHON_ROOT=/path/to/python-v1.1.0 npm test
npm run test:package
npm audit
```

Tests live in `test/*.ts`. `npm test` builds declarations, runs strict test
type-checking, then executes the tests with Node's type-stripping flag (including
on Node 22.13). Release/repository automation remains JavaScript.
`npm run test:package` checks that the packed declarations resolve from a
separate TypeScript consumer. The package root exposes only pure protocol helpers
(`VERSION`, `VERSION_LINE`, `reply`, `envelope`); importing it does not run the CLI.
The npm TypeScript indicator requires publishing these declarations in a new
version; it does not retroactively alter `0.1.0-preview.0`.

Python reference: 1.1.0 commit `8ca77cf31254c8287a2593fe484bb30a7dba2727`.
CI checks it out separately; `test/fixtures/python-reference.pin.json` verifies
selected source hashes before the ordinary list/discovery comparison tests run.
This limited comparison does not establish full send/handoff interoperability.
Python is a development oracle, never a runtime fallback. Match Node 22/24, macOS/Linux and the native dependency requirements.
Windows CI separately runs `npm run test:windows` and `npm run test:package`
on x64 Node 22/24. The Windows fixture compiles with the runner's .NET Framework
C# compiler and uses real locks/processes plus an isolated fake SSH endpoint
that invokes actual PowerShell; no live sessions or network destinations.
Keep `package-lock.json` tracked. Do not commit dist, node_modules, local
worktrees, credentials, agent state, transcripts or real test evidence.

### Local macOS ARM validation

GitHub Actions runs the Ubuntu and Windows Node 22/24 matrix. Run the native
macOS checks on the Mac mini using a clean checkout of the exact candidate commit,
Python 3.13, and the pinned Python reference above. Keep the reference checkout
at that revision and set `SESSION_PEER_PYTHON_ROOT` to its absolute path.
Run the following under both Node 22 and 24. Use a fresh worktree for each
version so the release packaging check starts without a `release-dist` directory:

```sh
npm ci --ignore-scripts
npm test
npm run test:package
npm ci --prefix packages/session-peer-mcp --ignore-scripts --legacy-peer-deps
npm run test:mcp
node scripts/release.mjs pack
node scripts/release.mjs artifact
npm audit --prefix packages/session-peer-mcp --omit=dev --legacy-peer-deps
npm audit
```

With Node 24, also run `node scripts/check-repository.mjs`. Use isolated
fixtures and record the candidate SHA, macOS version and architecture,
Node/npm and Python versions, and pass, fail and skip counts. Review any
unexpected skip of a macOS-specific test. Keep the results separate from
GitHub Actions status and rerun the relevant checks if the candidate changes.

## Current version maintenance

For a source checkout, package.json is the current-version source. Update package
and lock metadata together through the normal npm workflow, then run:

```sh
npm run version:update
npm run version:check
node scripts/check-repository.mjs
```

The explicit `scripts/current-version-fields.json` inventory covers runtime
VERSION and selected current examples in the four READMEs/guides, API/shorthand
references and PARITY's current display. Only `{{version}}` spans change; the
rest of each authored line is checked exactly. Edit the matching inventory entry
when changing an owned translated line. Missing or unexpected matches refuse
before writes. The check is non-mutating and runs in the normal repository CI.
See `scripts/current-version.md` in the source checkout and
[issue #168](https://github.com/abruption/session-peer-ts/issues/168) for the
inventory boundary and synthetic build/package acceptance.

Dated comparison/release evidence, native/Python/skill versions and hashes,
finite compatibility rows, release policy and installation pins are reviewed
separately. The updater does not approve a release or extend compatibility.
Inspect the diff and rerun build/package checks before proposing a release.

## Safety and documentation

Preserve actual flock/owner evidence, ambiguity rejection, pre-submit revalidation,
SSH input/host boundaries and no retry after unknown outcomes. Never infer ACK
from queueing. Fixtures are not real-agent evidence. Live tests require explicit
authorization, dedicated targets and independent observation; CI never uses live
accounts, sessions or credentials. Security reports use SECURITY.md.
CodeQL default setup scans JavaScript/TypeScript and GitHub Actions; triage each
code-scanning alert with a fix PR or a documented dismissal reason.

Synchronize README.md, README.ko.md, README.ja.md and README.zh-CN.md. Update PARITY.md with feature/command/env/output changes, source baseline,
transport limits, evidence date and the relevant issue acceptance tests. Keep runtime
version/support status and install examples consistent. Product/source changes
do not authorize npm publication, production deployment or service restarts.
CI exercises release packaging without publishing. The manual publishing
workflow has separate confirmation and environment-approval gates; see
RELEASING.md before dispatching it. Never add publish credentials to PR tests.
Dependabot version updates for npm and GitHub Actions run weekly. Minor/patch
updates are grouped; major upgrades remain separate reviewed PRs. Auto-merge is
not enabled. GitHub vulnerability alerts and security-update settings are separate.
Keep lockfile, audit, native-load and platform tests for dependency updates.
The existing audit workflow still runs npm audit and registry signature checks.

The `secret-scan` workflow uses a checksum-pinned MIT Gitleaks CLI, not the
licensed Gitleaks GitHub Action. It scans full fetched Git history on PRs, main
pushes, weekly schedules and manual dispatch. Output is redacted and no secret
reports are uploaded. Treat a finding as requiring investigation; never blanket
allowlist credentials or assume a clean scan proves no past exposure.
