#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readPolicy } from './policy.mjs';
import { startServer } from './server.mjs';
import { SHUTDOWN_TIMEOUT_MS } from './worker.mjs';

try {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--help') {
    console.log('Usage: session-peer-mcp [--policy /absolute/path/policy.json]');
  } else {
    if (args.length !== 0 && !(args.length === 2 && args[0] === '--policy')) throw new Error();
    const metadata = JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8'));
    const core = new URL(import.meta.resolve('session-peer'));
    const { VERSION, reply } = await import(core.href);
    if (VERSION !== metadata.peerDependencies['session-peer']) throw new Error();
    const policy = readPolicy(args[1], reply);
    // Pipe errors can be emitted after the server has detached its listeners.
    const pipeFailed = () => { process.exitCode = 1; };
    process.stdin.on('error', pipeFailed);
    process.stdout.on('error', pipeFailed);
    const server = await startServer({ cli: fileURLToPath(new URL('cli.js', core)), policy, reply, version: metadata.version });
    const stop = () => { void server.close().catch(() => { process.exitCode = 1; }); };
    // Keep both handlers during worker cleanup, including a signal that
    // arrives just after terminal transport loss. They do not keep Node alive.
    process.on('SIGTERM', stop);
    process.on('SIGINT', stop);
    const { unexpected, pendingSend } = await server.closed;
    process.stdin.destroy();
    if (unexpected || pendingSend) {
      process.exitCode = 1;
      console.error('session-peer-mcp: transport closed. Unanswered sends have unknown outcomes. Do not retry automatically.');
    }
    // Even orderly EOF or a single SIGTERM can leave output blocked.
    // Allow cooperative cancellation and forced worker cleanup first.
    setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
  }
} catch {
  console.error('session-peer-mcp: startup refused; check the core version and policy.');
  process.exitCode = 2;
}
