import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { deserializeMessage, serializeMessage } from '@modelcontextprotocol/sdk/shared/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { authorizeList, authorizeSend, PolicyError } from './policy.mjs';
import { DEFAULT_TIMEOUT_MS, runWorker } from './worker.mjs';

// A JSON-escaped supplementary character can occupy 12 bytes. Allow all
// compact schema-sized arguments plus framing, then validate UTF-8 budgets.
const MAX_FRAME = 1024 * 1024;
const MAX_TEXT = 64 * 1024;
const MAX_RESULT = 512 * 1024;
const MAX_ACTIVE = 2;
const destination = { type: 'string', maxLength: 48 };
const agent = { type: 'string', enum: ['claude', 'codex'] };

const tools = [
  {
    name: 'list_sessions',
    description: 'List sessions for an operator-authorized destination and agent.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: { type: 'object', additionalProperties: false, properties: { destination, agent, all: { type: 'boolean' } } },
  },
  {
    name: 'send_message',
    description: 'Submit one message to an operator-authorized destination and target. Submission is not confirmation of receipt.',
    annotations: { destructiveHint: true, idempotentHint: false, openWorldHint: true },
    inputSchema: { type: 'object', additionalProperties: false, required: ['target', 'message'],
      properties: { destination, target: { type: 'string', minLength: 1, maxLength: 4096 },
        message: { type: 'string', minLength: 1, maxLength: MAX_TEXT,
          description: 'At most 65,536 UTF-8 bytes for Claude or 32,768 for Codex.' }, dryRun: { type: 'boolean' } } },
  },
];

function validDestination(input) {
  return input.destination === undefined ||
    (typeof input.destination === 'string' && input.destination.length <= 48);
}

function validate(name, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || !validDestination(input)) return false;
  const keys = Object.keys(input);
  if (name === 'list_sessions') return keys.every(key => ['destination', 'agent', 'all'].includes(key)) &&
    (input.agent === undefined || ['claude', 'codex'].includes(input.agent)) &&
    (input.all === undefined || typeof input.all === 'boolean');
  if (name === 'send_message') return keys.every(key => ['destination', 'target', 'message', 'dryRun'].includes(key)) &&
    typeof input.target === 'string' && input.target.length > 0 && input.target.length <= 4096 &&
    typeof input.message === 'string' && !!input.message.trim() && input.message.isWellFormed() && !input.message.includes('\0') &&
    Buffer.byteLength(input.message, 'utf8') <= MAX_TEXT &&
    (input.dryRun === undefined || typeof input.dryRun === 'boolean');
  return false;
}

function refused(error) {
  return { schemaVersion: 1, ok: false, status: 'refused', error, submitted: false,
    consumptionConfirmed: false, retryAllowed: false };
}

function result(value) {
  const text = JSON.stringify(value);
  return { isError: value.ok !== true, structuredContent: value, content: [{ type: 'text', text }] };
}

async function executeList(cli, decision, all, signal, run) {
  const { route, agents } = decision;
  if (agents.length === 1) return run({ cli, signal, operation: { route, agent: agents[0], command: 'list', all } });
  // Each agent has its own eligibility and Codex home. Keep a healthy agent's
  // results if the other lookup fails or cancellation stops remaining work.
  const outcome = { schemaVersion: 1, command: 'list', ok: true, sessions: [], discovery: {} };
  let completed = false;
  for (const agent of agents) {
    if (signal.aborted) {
      outcome.discovery[agent] = { status: 'error', error: 'cancelled' };
      outcome.ok = false;
      continue;
    }
    const item = await run({ cli, signal, operation: { route, agent, command: 'list', all } });
    if (Array.isArray(item.sessions)) outcome.sessions.push(...item.sessions);
    outcome.discovery[agent] = item.discovery?.[agent] ?? {
      status: 'error', error: item.error ?? 'discovery_failed',
    };
    if (item.ok) completed = true;
    else outcome.ok = false;
  }
  if (!outcome.ok) outcome.error = signal.aborted && !completed && outcome.sessions.length === 0 ? 'cancelled' : 'partial_discovery';
  // Bound the combined result without replacing successful agent rows on an
  // ordinary partial failure. Each worker already has its own output cap.
  if (Buffer.byteLength(JSON.stringify(outcome), 'utf8') > MAX_RESULT)
    return refused('result_too_large');
  return outcome;
}

// Use the SDK's JSON-RPC codec, but bound a line independently of how the OS
// splits or combines writes. Copy each byte once, including fragmented input.
function stdioConnection(stdin, stdout) {
  const frame = Buffer.alloc(MAX_FRAME);
  const closed = Promise.withResolvers();
  const requests = new Set(), pendingSends = new Set(), writes = new Set();
  let used = 0, ended = false, cancelledSend = false;
  const forward = chunk => {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    for (let start = 0; start < bytes.length && !ended;) {
      const lf = bytes.indexOf(10, start);
      const end = lf < 0 ? bytes.length : lf + 1;
      if (used + end - start > MAX_FRAME) return lost();
      used += bytes.copy(frame, used, start, end);
      start = end;
      if (lf < 0) break;
      const line = frame.toString('utf8', 0, used - 1).replace(/\r$/, '');
      used = 0;
      let message;
      try { message = deserializeMessage(line); }
      catch (error) { transport.onerror?.(error); continue; }
      // Do not let a concurrent duplicate answer for an outstanding send.
      if ('method' in message && 'id' in message) {
        if (requests.has(message.id)) continue;
        requests.add(message.id);
      }
      if (message.method === 'notifications/cancelled') {
        const id = message.params?.requestId;
        requests.delete(id);
        // The SDK suppresses the reply to a cancelled request. Keep one
        // uncertainty flag, not an unbounded history of cancelled IDs.
        if (pendingSends.delete(id)) cancelledSend = true;
      }
      transport.onmessage?.(message);
    }
  };
  const eof = () => finish(false);
  const lost = () => finish(true);
  function finish(unexpected) {
    if (ended) return;
    ended = true;
    const pendingSend = cancelledSend || pendingSends.size > 0;
    stdin.off('data', forward).off('end', eof);
    for (const stream of [stdin, stdout]) {
      stream.off('close', lost);
      // A destroy(error) on the other pipe may have queued an error event.
      if (stream.destroyed && stream.errored) stream.once('close', () => stream.off('error', lost));
      else stream.off('error', lost);
    }
    if (!stdin.listenerCount('data')) stdin.pause();
    transport.onclose?.();
    for (const reject of writes) reject(new Error('Transport closed'));
    writes.clear();
    requests.clear();
    pendingSends.clear();
    closed.resolve({ unexpected, pendingSend });
  }
  const transport = {
    async start() {
      stdout.once('error', lost).once('close', lost);
      stdin.once('error', lost).once('close', lost).once('end', eof).on('data', forward);
      if (stdin.readableEnded) eof();
      else if (stdin.destroyed || stdout.destroyed) lost();
    },
    async close() { eof(); },
    async send(message) {
      if (ended) throw new Error('Transport closed');
      // A worker can finish before its response has cleared a blocked pipe.
      // The write callback confirms local output only, never client receipt.
      try {
        await new Promise((resolve, reject) => {
          writes.add(reject);
          stdout.write(serializeMessage(message), error => {
            writes.delete(reject);
            if (error) reject(error);
            else { requests.delete(message.id); pendingSends.delete(message.id); resolve(); }
          });
        });
      } catch (error) { lost(); throw error; }
    },
  };
  return { transport, closed: closed.promise, pendingSends };
}

export async function startServer({ cli, policy, reply, version, stdin = process.stdin, stdout = process.stdout, run = runWorker }) {
  const active = new Set();
  const server = new Server({ name: 'session-peer-mcp', version }, { capabilities: { tools: {} } });
  const { transport, closed, pendingSends } = stdioConnection(stdin, stdout);
  server.onclose = () => { for (const controller of active) controller.abort(); };
  // Recoverable protocol errors cannot cancel unrelated in-flight calls.
  server.onerror = () => {};
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }, extra) => {
    const input = params.arguments ?? {};
    if (!validate(params.name, input)) return result(refused('invalid_tool_arguments'));
    if (active.size >= MAX_ACTIVE) return result(refused('server_busy'));
    const controller = new AbortController();
    active.add(controller);
    const signal = AbortSignal.any([controller.signal, extra.signal, AbortSignal.timeout(DEFAULT_TIMEOUT_MS)]);
    let effectfulWorkerCalled = false;
    try {
      if (signal.aborted) return result(refused('cancelled'));
      if (params.name === 'list_sessions') {
        const decision = authorizeList(policy, input);
        return result(await executeList(cli, decision, input.all ?? false, signal, run));
      }
      const decision = authorizeSend(policy, input, reply);
      if (decision.agent === 'codex' && Buffer.byteLength(input.message, 'utf8') > 32768)
        return result(refused('invalid_message'));
      effectfulWorkerCalled = input.dryRun !== true;
      if (effectfulWorkerCalled) pendingSends.add(extra.requestId);
      const outcome = await run({ cli, signal, operation: {
        ...decision, command: 'send', message: input.message, dryRun: input.dryRun ?? false,
      } });
      return result(outcome);
    } catch (error) {
      if (effectfulWorkerCalled)
        return result({ ...refused('mcp_operation_failed'), submitted: null, status: 'unknown' });
      return result(refused(error instanceof PolicyError ? 'operation_not_allowed' : 'mcp_operation_failed'));
    } finally {
      active.delete(controller);
    }
  });

  await server.connect(transport);
  return { close: () => server.close(), closed };
}
