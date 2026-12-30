import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '../packages/session-peer-mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js';
import { StdioClientTransport } from '../packages/session-peer-mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js';

const root = mkdtempSync(join(process.env.TASK_TEMP ?? tmpdir(), 'codex-mcp-package-'));
const npm = process.env.npm_execpath;
assert.ok(npm, 'invoke through npm run test:mcp');
const optional = resolve('packages/session-peer-mcp');
const npmEnv = { ...process.env, npm_config_cache: join(root, 'npm-cache'),
  npm_config_userconfig: join(root, 'empty-npmrc') };
const runNpm = (args, cwd) => execFileSync(process.execPath, [npm, ...args], {
  cwd, env: npmEnv, encoding: 'utf8', timeout: 120000,
});
const pack = (cwd, destination) => {
  const [metadata] = JSON.parse(runNpm(['pack', '--ignore-scripts', '--json', '--pack-destination', destination], cwd));
  return { archive: join(destination, metadata.filename), version: metadata.version,
    files: metadata.files.map(({ path }) => path).sort() };
};

// Keep the parent end of the pipe open on overflow and SIGTERM. A timeout
// kills only this fixture and must fail the test, never mask a hung companion.
async function checkShutdown(bin, env, mode) {
  // An idle CLI can naturally exit before the parent receives the warning.
  // Hold a separate pipe only for the late-signal test, and close it after
  // the CLI's own signal listener handles TERM. The preload adds no listener.
  const lateSignal = mode === 'overflow-signal';
  const preload = new URL('./fixtures/mcp-shutdown-keepalive.mjs', import.meta.url).href;
  const child = spawn(process.execPath, lateSignal ? ['--import', preload, bin] : [bin],
    { env, stdio: lateSignal ? ['pipe', 'pipe', 'pipe', 'pipe'] : ['pipe', 'pipe', 'pipe'] });
  const barrier = lateSignal ? child.stdio[3] : undefined;
  const closed = once(child, 'close');
  let watchdogFired = false;
  const timer = setTimeout(() => { watchdogFired = true; child.kill('SIGKILL'); }, 10000);
  let stdout = '', stderr = '', ready = false, pipeError, barrierError;
  let termAttempted = false, termAccepted = false, marker = '';
  if (barrier) {
    barrier.setEncoding('utf8');
    barrier.on('error', error => { barrierError = error; });
    barrier.on('data', chunk => {
      if (marker.length + chunk.length > 'term-handled\n'.length) {
        barrier.destroy(new Error('unexpected shutdown marker'));
        return;
      }
      marker += chunk;
      if (marker === 'term-handled\n') barrier.end();
    });
  }
  child.stdin.on('error', error => { pipeError = error; });
  child.stderr.on('data', chunk => {
    stderr += chunk;
    if (lateSignal && !termAttempted && stderr.includes('unknown outcomes')) {
      termAttempted = true;
      termAccepted = child.kill('SIGTERM');
    }
  });
  child.stdout.on('data', chunk => {
    stdout += chunk;
    if (ready || !stdout.includes('\n')) return;
    ready = true;
    if (mode === 'eof') child.stdin.end();
    else if (mode === 'signal') child.kill('SIGTERM');
    else child.stdin.write('PRIVATE-SENTINEL' + ' '.repeat(1024 * 1024));
  });
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }) + '\n');
  try {
    const [code, signal] = await closed;
    const outcome = JSON.stringify({ mode, code, signal, watchdogFired, termAttempted, termAccepted,
      markerReceived: marker === 'term-handled\n', barrierError: barrierError?.code ?? null });
    assert.equal(watchdogFired, false, outcome);
    assert.equal(ready, true, outcome);
    assert.equal(JSON.parse(stdout).id, 1);
    assert.doesNotMatch(stderr, /PRIVATE-SENTINEL/);
    if (mode.startsWith('overflow')) {
      assert.match(stderr, /unknown outcomes.*Do not retry automatically/);
      if (pipeError) assert.equal(pipeError.code, 'EPIPE');
      assert.equal(code, 1, outcome);
      if (lateSignal) {
        assert.ifError(barrierError);
        assert.equal(termAccepted, true, outcome);
        assert.equal(marker, 'term-handled\n', outcome);
      }
    } else {
      assert.ifError(pipeError);
      assert.equal(code, 0, outcome);
    }
    assert.equal(signal, null, outcome);
  } finally { clearTimeout(timer); child.stdin.destroy(); barrier?.destroy(); }
}
try {
  const core = pack(process.cwd(), root);
  assert.ok(core.files.every(path => !path.startsWith('packages/') && !path.startsWith('plugins/')));
  const mcp = pack(optional, root);
  assert.deepEqual(mcp.files, ['LICENSE', 'README.md', 'cli.mjs', 'package.json', 'policy.mjs', 'server.mjs', 'worker.mjs']);
  const mcpMeta = JSON.parse(readFileSync(join(optional, 'package.json'), 'utf8'));
  const peer = mcpMeta.peerDependencies['session-peer'];
  const prefix = join(root, 'install');
  const home = join(root, 'home');
  for (const dir of [prefix, home]) mkdirSync(dir);
  assert.equal(core.version, peer);
  assert.equal(mcp.version, peer);
  runNpm(['install', '--prefix', prefix, '--ignore-scripts', '--no-audit', '--no-fund',
    '--registry', 'https://registry.npmjs.org/', core.archive, mcp.archive], root);
  const bin = join(prefix, 'node_modules/session-peer-mcp/cli.mjs');
  const client = new Client({ name: 'package-fixture', version: '1.0.0' });
  const env = { ...process.env, HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: join(home, '.claude'),
    CODEX_HOME: join(home, '.codex'), SESSION_PEER_TAILSCALE: 'off', SESSION_PEER_UPDATE_NOTICE: '' };
  await checkShutdown(bin, env, 'eof');
  await checkShutdown(bin, env, 'overflow');
  if (process.platform !== 'win32') {
    await checkShutdown(bin, env, 'signal');
    await checkShutdown(bin, env, 'overflow-signal');
  }
  const transport = new StdioClientTransport({ command: process.execPath, args: [bin], env });
  try {
    await client.connect(transport);
    const list = await client.callTool({ name: 'list_sessions' });
    assert.deepEqual(list.structuredContent.sessions, []);
    const send = await client.callTool({ name: 'send_message', arguments: { target: 'claude:1', message: 'fixture' } });
    assert.equal(send.structuredContent.error, 'operation_not_allowed');
  } finally { await client.close(); }
  const relay = createServer({ allowHalfOpen: true });
  let connections = 0;
  let receive;
  relay.on('connection', socket => {
    connections++;
    if (receive) receive(socket);
    else socket.destroy();
  });
  const inbox = process.platform === 'win32' ? '\\\\.\\pipe\\session-peer-mcp-fixture-' + process.pid : join(root, 's');
  relay.listen(inbox);
  await once(relay, 'listening');
  try {
    const sessions = join(home, '.claude/sessions');
    mkdirSync(sessions, { recursive: true });
    writeFileSync(join(sessions, process.pid + '.json'),
      JSON.stringify({ pid: process.pid, startedAt: Date.now(), name: 'fixture', messagingSocketPath: inbox }));
    const policy = join(root, 'test-policy.json');
    writeFileSync(policy, JSON.stringify({ schemaVersion: 1, destinations: [{
      id: 'local', transport: 'local', agents: ['claude'], capabilities: ['send'],
    }] }), { mode: 0o600 });
    const fixture = new Client({ name: 'dry-run-fixture', version: '1.0.0' });
    const channel = new StdioClientTransport({ command: process.execPath, args: [bin, '--policy', policy], env });
    try {
      await fixture.connect(channel);
      const check = await fixture.callTool({ name: 'send_message',
        arguments: { target: 'claude:' + process.pid, message: 'fixture', dryRun: true } });
      assert.equal(check.structuredContent.status, 'validated', JSON.stringify(check.structuredContent));
      assert.equal(check.structuredContent.submitted, false);
      assert.equal(connections, 0);
    } finally { await fixture.close(); }
    if (process.platform !== 'win32') {
      // Hold the synthetic Unix inbox open after its one complete message.
      // Only then overflow the transport while the worker is still draining.
      const child = spawn(process.execPath, [bin, '--policy', policy], { env, stdio: ['pipe', 'pipe', 'pipe'] });
      const closed = once(child, 'close');
      const timer = setTimeout(() => child.kill('SIGKILL'), 10000);
      let peer, input = '', stderr = '', stdout = '';
      receive = socket => {
        peer = socket;
        socket.on('data', part => { input += part; });
        socket.once('end', () => child.stdin.write(' '.repeat(1024 * 1024 + 1)));
      };
      child.stdin.on('error', error => { if (error.code !== 'EPIPE') throw error; });
      child.stdout.on('data', chunk => { stdout += chunk; });
      child.stderr.on('data', chunk => { stderr += chunk; });
      try {
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'tools/call', id: 2,
          params: { name: 'send_message', arguments: { target: 'claude:' + process.pid, message: 'INBOX-FIXTURE' } } }) + '\n');
        const [code, signal] = await closed;
        assert.equal(signal, null);
        assert.equal(code, 1);
        assert.equal(connections, 1);
        assert.equal(JSON.parse(input).message.content, 'INBOX-FIXTURE');
        assert.equal(stdout, '');
        assert.match(stderr, /unknown outcomes.*Do not retry automatically/);
        assert.doesNotMatch(stderr, /INBOX-FIXTURE/);
      } finally { clearTimeout(timer); peer?.destroy(); child.stdin.destroy(); }
    }
  } finally { await new Promise(resolve => relay.close(resolve)); }
  runNpm(['uninstall', '--prefix', prefix, '--ignore-scripts', '--no-audit', '--no-fund', 'session-peer-mcp', 'session-peer'], root);
  console.log('Optional package smoke passed: isolated paired install, stdio list/refusal/real dry-run, uninstall.');
} finally { rmSync(root, { recursive: true, force: true }); }
