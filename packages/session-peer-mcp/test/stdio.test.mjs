import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { PassThrough, Writable } from 'node:stream';
import { setImmediate } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { runWorker } from '../worker.mjs';
import { startServer } from '../server.mjs';

const local = { transport: 'local', id: 'local' };

const sendFrame = (id, message, target = 'claude:1') => JSON.stringify({
  jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'send_message', arguments: { target, message } },
}) + '\n';
const listFrame = id => JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/list', params: {} }) + '\n';

async function channel(t, run) {
  const stdin = new PassThrough(), stdout = new PassThrough(), replies = new Map();
  let buffered = '';
  stdout.setEncoding('utf8').on('data', chunk => {
    const lines = (buffered + chunk).split('\n');
    buffered = lines.pop();
    for (const line of lines) {
      const frame = JSON.parse(line);
      assert.ok(!replies.has(frame.id));
      replies.set(frame.id, frame.result);
    }
  });
  const policy = new Map([['local', { ...local, agents: ['claude', 'codex'], capabilities: ['send'], codexHome: '/fixture' }]]);
  const server = await startServer({ stdin, stdout, policy, version: 'fixture', run });
  t.after(async () => { await server.close(); stdin.destroy(); stdout.destroy(); });
  return { stdin, stdout, replies, server };
}

test('oversized tool text cannot cancel a concurrent send or swallow the next request', { timeout: 5000 }, async t => {
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  let calls = 0;
  const { stdin, replies } = await channel(t, async ({ signal }) => {
    calls++;
    entered.resolve(signal);
    await release.promise;
    return { ok: true, status: 'posted', submitted: true, consumptionConfirmed: false };
  });
  t.after(() => release.resolve());
  stdin.write(sendFrame(1, 'a'.repeat(65536)));
  const signal = await entered.promise;
  const korean = Buffer.from(sendFrame(2, '한'.repeat(44000)));
  stdin.write(korean.subarray(0, 8192));
  stdin.write(korean.subarray(8192));
  // Two legal-size JSON lines in a single input chunk exceed 1 MiB together.
  const escaped = id => sendFrame(id, 'placeholder').replace('placeholder', '\\ud83d\\ude00'.repeat(65536));
  stdin.write(escaped(3) + escaped(4) + '{bad json}\n{}\n' + listFrame(5).replace('\n', '\r\n'));
  stdin.write(sendFrame(6, 'x'.repeat(32769), 'codex:01900000-0000-7000-8000-000000000001'));
  await setImmediate();
  assert.equal(signal.aborted, false);
  for (const id of [2, 3, 4, 6]) {
    const result = replies.get(id);
    assert.equal(result.isError, true);
    assert.equal(result.structuredContent.error, id === 6 ? 'invalid_message' : 'invalid_tool_arguments');
    assert.equal(result.structuredContent.submitted, false);
    assert.equal(result.structuredContent.retryAllowed, false);
  }
  assert.equal(replies.get(5).tools.length, 2);
  release.resolve();
  await setImmediate();
  assert.equal(replies.get(1).structuredContent.status, 'posted');
  assert.equal(calls, 1);
});

test('the stdin limit applies per encoded line and a terminal overflow aborts the held worker', { timeout: 5000 }, async t => {
  const entered = Promise.withResolvers();
  const { stdin, replies, server } = await channel(t, async ({ signal }) => {
    entered.resolve(signal);
    await once(signal, 'abort');
    return { ok: false, submitted: null, status: 'unknown' };
  });
  const limit = 1024 * 1024;
  stdin.write(listFrame(1).padStart(limit) + listFrame(2));
  await setImmediate();
  assert.equal(replies.size, 2);
  stdin.write(sendFrame(3, 'hold'));
  const signal = await entered.promise;
  stdin.write(Buffer.alloc(limit, 32));
  assert.equal(signal.aborted, false);
  stdin.write('x');
  assert.deepEqual(await server.closed, { unexpected: true, pendingSend: true });
  assert.equal(signal.aborted, true);
  assert.equal(stdin.listenerCount('data'), 0);
  await server.close();
  assert.equal(replies.size, 2);
});

test('stream failures are terminal, EOF and caller close are orderly and idempotent', { timeout: 5000 }, async t => {
  for (const event of ['input error', 'output error', 'input close', 'output close', 'eof', 'requested']) {
    const { stdin, stdout, server } = await channel(t, () => assert.fail('unexpected worker'));
    if (event === 'eof') stdin.end();
    else if (event === 'requested') await server.close();
    else (event.startsWith('input') ? stdin : stdout).destroy(event.endsWith('error') ? Error('private') : undefined);
    assert.deepEqual(await server.closed, { unexpected: !['eof', 'requested'].includes(event), pendingSend: false }, event);
    await server.close();
    assert.equal(stdin.listenerCount('data'), 0);
    assert.equal(stdout.listenerCount('error'), 0);
  }
});

test('a completed send stays uncertain until the response clears a blocked output', { timeout: 5000 }, async t => {
  for (const flush of [false, true]) {
    const stdin = new PassThrough(), writing = Promise.withResolvers();
    const stdout = new Writable({ highWaterMark: 1, write(_bytes, _encoding, done) { writing.resolve(done); } });
    const policy = new Map([['local', { ...local, agents: ['claude'], capabilities: ['send'] }]]);
    const server = await startServer({ stdin, stdout, policy, version: 'fixture',
      run: async () => ({ ok: true, status: 'posted', submitted: true, consumptionConfirmed: false }) });
    t.after(() => { stdin.destroy(); stdout.destroy(); });
    stdin.write(sendFrame(1, 'fixture'));
    const done = await writing.promise;
    assert.equal(stdout.writableNeedDrain, true);
    if (flush) { done(); await setImmediate(); }
    stdin.end();
    assert.deepEqual(await server.closed, { unexpected: false, pendingSend: !flush });
    if (!flush) done();
    assert.equal(stdin.listenerCount('data'), 0);
  }
});

test('a duplicate ID or cancellation cannot clear evidence of an unanswered send', { timeout: 5000 }, async t => {
  for (const cancel of [false, true]) {
    const entered = Promise.withResolvers();
    const { stdin, server, replies } = await channel(t, async ({ signal }) => {
      entered.resolve();
      await once(signal, 'abort');
      return { ok: false, status: 'unknown', submitted: null };
    });
    stdin.write(sendFrame(1, 'hold'));
    await entered.promise;
    stdin.write(listFrame(1));
    if (cancel) stdin.write(JSON.stringify({
      jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 1 },
    }) + '\n');
    await setImmediate();
    stdin.end(listFrame(2).trimEnd());
    assert.deepEqual(await server.closed, { unexpected: false, pendingSend: true });
    assert.equal(replies.size, 0);
  }
});

test('simultaneous pipe errors close the server once without leaking listeners', async t => {
  const { stdin, stdout, server } = await channel(t, () => assert.fail('unexpected worker'));
  stdin.destroy(Error('input failure'));
  stdout.destroy(Error('output failure'));
  assert.deepEqual(await server.closed, { unexpected: true, pendingSend: false });
  await setImmediate();
  assert.equal(stdin.listenerCount('error'), 0);
  assert.equal(stdout.listenerCount('error'), 0);
});

function fixture(t) {
  const dir = mkdtempSync(join(process.env.TASK_TEMP ?? tmpdir(), 'codex-mcp-test-'));
  const cli = join(dir, 'mock-cli.mjs'), effects = join(dir, 'effects.jsonl');
  writeFileSync(cli, `
    import { appendFileSync } from 'node:fs';
    const [command, ...args] = process.argv.slice(2);
    let input = '';
    for await (const chunk of process.stdin) input += chunk;
    appendFileSync(${JSON.stringify(effects)}, JSON.stringify({command,args,input}) + '\\n');
    if (input === 'hold') {
      process.on('message', message => {
        if (message === 'session-peer:cancel') {
          appendFileSync(${JSON.stringify(effects)}, '{"cancelled":true}\\n');
          process.exit(130);
        }
      });
      setInterval(() => {}, 5000);
    } else {
      const data = command === 'list' ?
        (args.includes('--agent=codex') ?
          {ok:false,sessions:[],discovery:{codex:{status:'error',error:'fixture_failure'}}} :
          {ok:true,sessions:[{agent:'claude',id:'1'}],discovery:{claude:{status:'ok'}}}) :
        {ok:true,status:'posted',submitted:true,consumptionConfirmed:false};
      console.log(JSON.stringify({schemaVersion:1,command,...data}));
      process.exitCode = data.ok ? 0 : 1;
      process.disconnect?.();
    }
  `);
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return { dir, cli, effects };
}

test('real stdio handshake exposes policy-scoped tools and preserves partial discovery and single submission', async t => {
  const f = fixture(t);
  const server = new URL('../server.mjs', import.meta.url).href;
  const policy = new URL('../policy.mjs', import.meta.url).href;
  const entry = join(f.dir, 'fixture-server.mjs');
  const localHome = join(f.dir, 'codex');
  const rawPolicy = JSON.stringify({ schemaVersion: 1, destinations: [
    { ...local, agents: ['claude', 'codex'], capabilities: ['list'], codexHome: localHome },
    { ...local, id: 'send-claude', agents: ['claude'], capabilities: ['send'] },
  ] });
  writeFileSync(entry, `
    import { startServer } from ${JSON.stringify(server)};
    import { parsePolicy } from ${JSON.stringify(policy)};
    const reply = () => { throw Error('fixture'); };
    const policy = parsePolicy(${JSON.stringify(rawPolicy)}, reply);
    await startServer({cli:${JSON.stringify(f.cli)},policy,reply,version:'0.7.0'});
  `);
  const client = new Client({ name: 'fixture', version: '1.0.0' });
  const transport = new StdioClientTransport({ command: process.execPath, args: [entry] });
  t.after(() => client.close());
  await client.connect(transport);
  const exposed = await client.listTools();
  assert.deepEqual(exposed.tools.map(tool => tool.name), ['list_sessions', 'send_message']);
  assert.equal(exposed.tools[1].annotations.idempotentHint, false);
  const blocked = await client.callTool({ name: 'send_message', arguments: { target: 'claude:1', message: 'denied' } });
  assert.equal(blocked.structuredContent.error, 'operation_not_allowed');
  const tooLarge = await client.callTool({ name: 'send_message',
    arguments: { destination: 'send-claude', target: 'claude:1', message: '한'.repeat(44000) } });
  assert.equal(tooLarge.structuredContent.error, 'invalid_tool_arguments');
  assert.equal(tooLarge.structuredContent.submitted, false);
  const partial = await client.callTool({ name: 'list_sessions' });
  assert.equal(partial.isError, true);
  assert.deepEqual(partial.structuredContent.sessions, [{ agent: 'claude', id: '1' }]);
  assert.equal(partial.structuredContent.discovery.codex.status, 'error');
  const sent = await client.callTool({ name: 'send_message',
    arguments: { destination: 'send-claude', target: 'claude:1', message: '--literal body' } });
  assert.equal(sent.structuredContent.status, 'posted');
  assert.equal(sent.structuredContent.consumptionConfirmed, false);
  const effects = readFileSync(f.effects, 'utf8').trim().split('\n').map(JSON.parse);
  assert.deepEqual(effects.map(e => e.command), ['list', 'list', 'send']);
  assert.equal(effects[2].input, '--literal body');
  assert.ok(!effects[2].args.some(a => a.includes('literal body')));
  assert.ok(effects[2].args.includes('--no-from') && effects[2].args.includes('--no-reply-to'));
});

test('a launched effectful worker times out as unknown and receives cooperative cancellation', async t => {
  const f = fixture(t);
  const outcome = await runWorker({ cli: f.cli, timeoutMs: 1000, operation: {
    command: 'send', agent: 'claude', route: local, to: 'claude:1', message: 'hold', dryRun: false,
  } });
  assert.equal(outcome.status, 'unknown');
  assert.equal(outcome.submitted, null);
  assert.equal(outcome.retryAllowed, false);
  const lines = readFileSync(f.effects, 'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(lines[0].command, 'send');
  assert.deepEqual(lines.slice(1), [{ cancelled: true }]);
});

test('the real core worker refuses a truncated stdin body before selecting a target', async t => {
  const f = fixture(t);
  const cli = fileURLToPath(new URL('../../../dist/cli.js', import.meta.url));
  const child = spawn(process.execPath, [cli, 'send', '--json', '--no-from',
    '--no-reply-to', '--no-update-notice', '--to=claude:fixture'],
  { stdio: ['pipe', 'pipe', 'pipe', 'ipc'], env: { ...process.env,
    CLAUDE_CONFIG_DIR: join(f.dir, 'claude'), SESSION_PEER_MCP_WORKER: '1',
    SESSION_PEER_MCP_BODY_BYTES: '32' } });
  const output = [];
  child.stdout.on('data', bytes => output.push(bytes));
  child.stderr.resume();
  const closed = once(child, 'close');
  child.stdin.end('partial');
  const [code] = await closed;
  const outcome = JSON.parse(Buffer.concat(output).toString('utf8'));
  assert.equal(code, 2);
  assert.equal(outcome.error, 'worker_input_incomplete');
  assert.equal(outcome.submitted, false);
});
