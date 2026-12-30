import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs, { closeSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { syncBuiltinESMExports } from 'node:module';
import { createHash } from 'node:crypto';
import childProcess, { execFileSync } from 'node:child_process';
import { inspectSkill, SKILL_METADATA_LIMIT, validateSkillMetadata } from '../dist/skill-metadata.js';
import { VERSION } from '../dist/protocol.js';
const fields = { version: '0.1.0', 'runtime-implementation': 'typescript', 'runtime-min-version': '0.1.0',
  'runtime-full-version': '0.1.0', 'runtime-capability-policy': 'probe-help' };
function fixtureText(values: Record<string, string> = fields, name = 'session-peer-ts') {
  return `---\nname: ${name}\ndescription: local only\nmetadata:\n${Object.entries(values).map(([key, value]) => `  ${key}: "${value}"`).join('\n')}\n---\nDo not execute this body or fetch https://fixture.invalid\n`;
}
function fixture(t: TestContext) {
  const root = realpathSync(mkdtempSync(join(process.env.TASK_TEMP ?? tmpdir(), 'codex-skill-metadata-'))), file = join(root, 'SKILL.md');
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); rmSync(root, { recursive: true, force: true }); });
  writeFileSync(file, fixtureText());
  return { root, file };
}
const compatible = { status: 'compatible', code: 'skill_contract_compatible', verification: 'metadata_only' };
const incompatible = { status: 'incompatible', code: 'skill_contract_mismatch', verification: 'metadata_only' };
const missing = { status: 'unknown', code: 'skill_metadata_missing' };
const unreadable = { status: 'unknown', code: 'skill_metadata_unreadable' };
function withoutPath(value: ReturnType<typeof inspectSkill>) { const { path: _path, ...rest } = value; return rest; }

test('finite runtime/profile matrix preserves published 0.3.2 and 0.3.3 profiles', () => {
  const legacy = fixtureText(), successor = fixtureText({ ...fields, version: '0.2.0', 'runtime-full-version': '0.3.2' });
  assert.deepEqual(validateSkillMetadata(legacy, '0.3.2'), compatible);
  assert.deepEqual(validateSkillMetadata(successor, '0.3.2'), incompatible);
  assert.equal(VERSION, '0.7.1');
  for (const text of [legacy, successor]) {
    assert.deepEqual(validateSkillMetadata(text, '0.3.3'), compatible);
    assert.deepEqual(validateSkillMetadata(text), compatible);
    assert.deepEqual(validateSkillMetadata(text, undefined), validateSkillMetadata(text, VERSION));
    for (const runtime of ['0.0.9', '0.3.7', '0.4.1', '1.0.0']) assert.deepEqual(validateSkillMetadata(text, runtime), incompatible);
    for (const runtime of [null, {}, 0, '', '0.3.3-preview.1', '00.3.3']) {
      assert.deepEqual(validateSkillMetadata(text, runtime), missing);
    }
  }
});

test('0.3.4 patch row permits only the two exact published profiles', () => {
  const successor = { ...fields, version: '0.2.0', 'runtime-full-version': '0.3.2' };
  assert.equal(VERSION, '0.7.1');
  for (const values of [fields, successor]) {
    assert.deepEqual(validateSkillMetadata(fixtureText(values), '0.3.4'), compatible);
    for (const key of Object.keys(values)) {
      assert.deepEqual(validateSkillMetadata(fixtureText({ ...values, [key]: 'unsupported' }), '0.3.4'), incompatible, key);
    }
    assert.deepEqual(validateSkillMetadata(fixtureText(values, 'session-peer'), '0.3.4'), incompatible);
    assert.deepEqual(validateSkillMetadata(fixtureText(values).replace('metadata:', 'metadata: []'), '0.3.4'), missing);
    for (const runtime of ['0.3.7', '0.4.1', '9.9.9']) assert.deepEqual(validateSkillMetadata(fixtureText(values), runtime), incompatible);
    for (const runtime of ['0.3.4-preview.1', '00.3.4']) assert.deepEqual(validateSkillMetadata(fixtureText(values), runtime), missing);
  }
  // Mixing legitimate fields from the two profiles must not create a third one.
  assert.deepEqual(validateSkillMetadata(fixtureText({ ...fields, 'runtime-full-version': '0.3.2' }), '0.3.4'), incompatible);
  assert.deepEqual(validateSkillMetadata(fixtureText({ ...successor, 'runtime-full-version': '0.1.0' }), '0.3.4'), incompatible);
});

test('0.3.6 release candidate carries forward only the finite 0.3.5 profiles', t => {
  const { file } = fixture(t);
  const successor = { ...fields, version: '0.2.1', 'runtime-full-version': '0.3.2' };
  const text = fixtureText(successor);
  assert.equal(VERSION, '0.7.1');
  for (const values of [fields, { ...fields, version: '0.2.0', 'runtime-full-version': '0.3.2' }, successor]) {
    const profile = fixtureText(values);
    assert.deepEqual(validateSkillMetadata(profile, '0.3.5'), compatible);
    assert.deepEqual(validateSkillMetadata(profile, '0.3.6'), compatible);
    assert.deepEqual(validateSkillMetadata(profile), compatible);
    assert.deepEqual(validateSkillMetadata(profile, undefined), compatible);
    writeFileSync(file, profile);
    assert.deepEqual(inspectSkill(file), { path: file, ...compatible });
    for (const runtime of ['0.3.7', '0.4.1', '9.9.9']) {
      assert.deepEqual(validateSkillMetadata(fixtureText(values), runtime), incompatible);
    }
  }
  for (const runtime of ['0.3.2', '0.3.3', '0.3.4']) assert.deepEqual(validateSkillMetadata(text, runtime), incompatible);
  assert.deepEqual(validateSkillMetadata(text), compatible);
  assert.deepEqual(validateSkillMetadata(text, undefined), compatible);
  writeFileSync(file, text);
  // The candidate doctor uses compiled 0.7.1; explicit historical rows remain unchanged.
  assert.deepEqual(inspectSkill(file), { path: file, ...compatible });
  for (const runtime of [null, {}, 0, '', '0.3.5-preview.1', '00.3.5', '0.3.6-preview.1', '00.3.6']) {
    assert.deepEqual(validateSkillMetadata(text, runtime), missing);
  }
  for (const runtime of ['0.3.5', '0.3.6', '0.4.0', '0.5.0', '0.5.1', '0.5.2', '0.6.0', '0.6.1', '0.6.2', '0.7.0', '0.7.1']) {
    for (const key of Object.keys(successor)) {
      assert.deepEqual(validateSkillMetadata(fixtureText({ ...successor, [key]: 'unsupported' }), runtime), incompatible, key);
      const omitted = { ...successor } as Record<string, string>; delete omitted[key];
      assert.deepEqual(validateSkillMetadata(fixtureText(omitted), runtime), missing, key);
      const line = `  ${key}: "${successor[key as keyof typeof successor]}"`;
      for (const duplicate of [line, `  ${key}: "different"`]) {
        assert.deepEqual(validateSkillMetadata(text.replace(line, `${line}\n${duplicate}`), runtime), missing, key);
      }
      assert.deepEqual(validateSkillMetadata(text.replace(line, `  ${key}: []`), runtime), missing, key);
    }
    assert.deepEqual(validateSkillMetadata(fixtureText(successor, 'session-peer'), runtime), incompatible);
    assert.deepEqual(validateSkillMetadata(fixtureText({ ...successor, 'runtime-implementation': 'python' }), runtime), incompatible);
    assert.deepEqual(validateSkillMetadata(fixtureText({ ...successor, 'runtime-full-version': '0.3.4' }), runtime), incompatible);
    assert.deepEqual(validateSkillMetadata(fixtureText({ ...successor, version: '0.2.2' }), runtime), incompatible);
    assert.deepEqual(validateSkillMetadata(text.replace('name: session-peer-ts', 'name: session-peer-ts\n  extra'), runtime), missing);
  }
});

test('each unsupported well-formed scalar differs from missing, duplicated or malformed evidence', () => {
  for (const key of Object.keys(fields)) {
    assert.deepEqual(validateSkillMetadata(fixtureText({ ...fields, [key]: 'unsupported' })), incompatible, key);
    const omitted = { ...fields } as Record<string, string>; delete omitted[key];
    assert.deepEqual(validateSkillMetadata(fixtureText(omitted)), missing, key);
    const line = `  ${key}: "${fields[key as keyof typeof fields]}"`;
    for (const value of [line, `  ${key}: "other"`]) assert.deepEqual(validateSkillMetadata(fixtureText().replace(line, `${line}\n${value}`)), missing, key);
    for (const value of ['[]', '{}', '*alias', '!tag value', '"unterminated', '"escaped\\nvalue"', '', '|', 'value: nested', '""']) {
      assert.deepEqual(validateSkillMetadata(fixtureText().replace(line, `  ${key}: ${value}`)), missing, `${key}:${value}`);
    }
  }
  for (const version of ['__proto__', 'constructor', 'toString']) assert.deepEqual(validateSkillMetadata(fixtureText({ ...fields, version })), incompatible);
  assert.deepEqual(validateSkillMetadata(fixtureText(fields, 'session-peer')), incompatible);
  for (const text of [fixtureText().replace('name: session-peer-ts\n', ''), fixtureText().replace('name: session-peer-ts', 'name: session-peer-ts\nname: session-peer-ts'),
    fixtureText().replace('metadata:', 'metadata: []'), fixtureText().replace('metadata:', 'metadata:\nmetadata:'),
    fixtureText().replace('  version:', '    version:'), fixtureText().replace('  version:', '\tversion:'), 'no frontmatter', '---\n---\n']) {
    assert.deepEqual(validateSkillMetadata(text), missing);
  }
});

test('root name forbids continuations across comments or map boundaries while ignored fields retain their scope', t => {
  const { file } = fixture(t);
  for (const values of [fields, { ...fields, version: '0.2.0', 'runtime-full-version': '0.3.2' }]) {
    const legacy = fixtureText(values), quoted = legacy.replace('name: session-peer-ts', 'name: "session-peer-ts"');
    const nameAfterMetadata = quoted.replace('name: "session-peer-ts"\n', '').replace('\n---\nDo not', '\nname: "session-peer-ts"\n---\nDo not');
    const plainNameAfterMetadata = nameAfterMetadata.replace('name: "session-peer-ts"', 'name: session-peer-ts');
    for (const base of [legacy, quoted, nameAfterMetadata, plainNameAfterMetadata]) {
      assert.deepEqual(validateSkillMetadata(base, '0.3.3'), compatible);
      const name = base.includes('name: "session-peer-ts"') ? 'name: "session-peer-ts"' : 'name: session-peer-ts';
      assert.deepEqual(validateSkillMetadata(base.replace(name, name.replace('name: ', 'name: \t')), '0.3.3'), compatible);
      assert.deepEqual(validateSkillMetadata(base.replace(name, name.replace('name: ', 'name:\t')), '0.3.3'), missing);
      for (const continuation of [' extra', '  extra', '    extra', '  name: session-peer-ts', '  metadata:', '\n  # comment\n\n  extra']) {
        const text = base.replace(name + '\n', name + '\n' + continuation + '\n');
        assert.deepEqual(validateSkillMetadata(text, '0.3.3'), missing);
        writeFileSync(file, text);
        assert.deepEqual(inspectSkill(file), { path: file, ...missing });
      }
      const comments = base.replace(name + '\n', name + '\n\n  # comment\n# another comment\n');
      assert.deepEqual(validateSkillMetadata(comments, '0.3.3'), compatible);
      assert.deepEqual(validateSkillMetadata(comments.replaceAll('\n', '\r\n'), '0.3.3'), compatible);
      const unrelated = base.replace(name + '\n', name + '\ndescription: |\n  ignored content\n  name: ignored-nested-value\n');
      assert.deepEqual(validateSkillMetadata(unrelated, '0.3.3'), compatible);
      assert.deepEqual(validateSkillMetadata(base + '  body content is not frontmatter\n', '0.3.3'), compatible);
      assert.deepEqual(validateSkillMetadata(base.replace(name, 'name: unsupported'), '0.3.3'), incompatible);
      assert.deepEqual(validateSkillMetadata(base.replace(name, 'name: unsupported\n  extra'), '0.3.3'), missing);
    }
    const orphan = quoted.replace('---\n', '---\n  extra\n');
    assert.deepEqual(validateSkillMetadata(orphan, '0.3.3'), missing);
    writeFileSync(file, orphan);
    assert.deepEqual(inspectSkill(file), { path: file, ...missing });
  }
});

test('limited scalar grammar accepts comments, quoting, CRLF and ignores unrelated root fields', () => {
  const legacy = fixtureText();
  assert.deepEqual(validateSkillMetadata(legacy.replace('metadata:', 'version: ignored-root-value\nmetadata: # section').replace('"0.1.0"', '0.1.0 # version')), compatible);
  assert.deepEqual(validateSkillMetadata(legacy.replaceAll('"', "'").replaceAll('\n', '\r\n')), compatible);
  assert.deepEqual(validateSkillMetadata('\uFEFF' + legacy), missing);
  assert.deepEqual(validateSkillMetadata(legacy.replace('\nmetadata:', '\rmetadata:')), missing);
  assert.deepEqual(validateSkillMetadata(legacy + '\u0000'), missing);
  for (const text of [legacy.replace('\nmetadata:', '\n"name": session-peer\nmetadata:'),
    legacy.replace('\nmetadata:', '\n"na\\u006de": session-peer\nmetadata:'),
    legacy.replace('\nmetadata:', '\nmetadata : {}\nmetadata:'),
    legacy.replace('  version: "0.1.0"', '  version: 0.1.0#not-a-comment'),
    legacy.replace('name: session-peer-ts', 'name:session-peer-ts'),
    legacy.replace('  version: "0.1.0"', '  version:"0.1.0"'),
    legacy.replace('metadata:', 'metadata:#not-a-map')]) assert.deepEqual(validateSkillMetadata(text), missing);
});

test('reader counts whole-file UTF8 bytes and accepts exact limit, not overflow or invalid UTF8', t => {
  const { file } = fixture(t); const bytes = Buffer.from(fixtureText());
  assert.deepEqual(validateSkillMetadata(fixtureText() + 'é'.repeat(SKILL_METADATA_LIMIT / 2)), unreadable);
  writeFileSync(file, Buffer.concat([bytes, Buffer.alloc(SKILL_METADATA_LIMIT - bytes.length, 0x78)]));
  assert.deepEqual(withoutPath(inspectSkill(file)), compatible);
  writeFileSync(file, Buffer.concat([readFileSync(file), Buffer.from('x')]));
  assert.deepEqual(withoutPath(inspectSkill(file)), unreadable);
  writeFileSync(file, Buffer.concat([bytes, Buffer.from([0xc3, 0x28])]));
  assert.deepEqual(withoutPath(inspectSkill(file)), unreadable);
  writeFileSync(file, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), bytes]));
  assert.deepEqual(withoutPath(inspectSkill(file)), missing);
});

test('reader rejects directories and POSIX FIFOs without reading, supports managed symlink entrypoints', t => {
  const { root, file } = fixture(t), directory = join(root, 'directory'); mkdirSync(directory);
  assert.deepEqual(withoutPath(inspectSkill(directory)), unreadable);
  const absent = inspectSkill(join(root, 'absent')); assert.equal(absent.status, 'missing'); assert.equal('verification' in absent, false);
  if (process.platform !== 'win32') {
    const fifo = join(root, 'fifo'); execFileSync('mkfifo', [fifo]);
    assert.deepEqual(withoutPath(inspectSkill(fifo)), unreadable);
    const alias = join(root, 'alias'); symlinkSync(file, alias);
    assert.deepEqual(withoutPath(inspectSkill(alias)), compatible); assert.equal(inspectSkill(alias).path, file);
  }
});

test('reader verifies descriptor/path stability for growth, truncation, replacement and observable same-size changes', async t => {
  for (const mutation of ['growth', 'truncation', ...(process.platform === 'win32' ? [] : ['replacement']), 'same-size'] as const) {
    await t.test(mutation, st => {
      const { file } = fixture(st), originalRead = fs.readSync;
      let changed = false, mutationFailure: { error: unknown } | undefined;
      let sameSizeTimes: { before: bigint; after: bigint } | undefined;
      st.mock.method(fs, 'readSync', ((fd: any, ...args: any[]) => {
        const count = (originalRead as any)(fd, ...args);
        if (!changed) {
          changed = true;
          try {
            if (mutation === 'growth') fs.appendFileSync(file, 'x'.repeat(SKILL_METADATA_LIMIT));
            else if (mutation === 'truncation') fs.truncateSync(file, 0);
            else if (mutation === 'replacement') { fs.unlinkSync(file); writeFileSync(file, fixtureText()); }
            else {
              const before = fs.statSync(file, { bigint: true });
              const text = fixtureText(); writeFileSync(file, text.replace('local only', 'other only'));
              // Windows can defer an automatic timestamp update while this file
              // is open. Make the metadata change observable without timing sleeps.
              fs.utimesSync(file, before.atime, new Date(Number(before.mtimeMs) + 1000));
              sameSizeTimes = { before: before.mtimeNs, after: fs.statSync(file, { bigint: true }).mtimeNs };
            }
          } catch (error) { mutationFailure = { error }; }
        }
        return count;
      }) as typeof fs.readSync); syncBuiltinESMExports();
      const result = inspectSkill(file);
      // Reader error handling must not turn a failed fixture assertion/setup
      // into the expected unreadable result and conceal a false positive.
      if (mutationFailure) throw mutationFailure.error;
      assert.equal(changed, true);
      if (mutation === 'same-size') {
        assert.ok(sameSizeTimes);
        assert.notEqual(sameSizeTimes.after, sameSizeTimes.before);
      }
      assert.deepEqual(withoutPath(result), unreadable);
    });
  }
});

test('reader rejects observed malformed-content rewrites during bounded chunked reads and closes its descriptor', async t => {
  for (const mutation of ['malformed-scalar', 'invalid-utf8'] as const) {
    await t.test(mutation, st => {
      const { file } = fixture(st), healthy = Buffer.from(fixtureText()), malformed = Buffer.from(healthy);
      const valueOffset = healthy.indexOf(Buffer.from('"0.1.0"'));
      assert.ok(valueOffset > 4);
      if (mutation === 'malformed-scalar') {
        malformed.write('[0.1.0]', valueOffset, 'utf8'); // Same seven bytes as the quoted scalar.
        assert.deepEqual(validateSkillMetadata(malformed.toString('utf8')), missing);
      } else {
        malformed[valueOffset] = 0xff;
        assert.throws(() => new TextDecoder('utf-8', { fatal: true }).decode(malformed));
      }
      assert.deepEqual(validateSkillMetadata(healthy.toString('utf8')), compatible);
      const read = fs.readSync, open = fs.openSync, close = fs.closeSync;
      const opened: number[] = [], closed: number[] = [], chunks: Buffer[] = [];
      const requests: { length: number; allocation: number }[] = [];
      let changed = false, fixtureFailure: { error: unknown } | undefined;
      let evidence: { before: fs.BigIntStats; after: fs.BigIntStats } | undefined;
      st.mock.method(fs, 'openSync', ((...args: any[]) => {
        const fd = (open as any)(...args); opened.push(fd); return fd;
      }) as typeof fs.openSync);
      st.mock.method(fs, 'closeSync', (fd: number) => { close(fd); closed.push(fd); });
      st.mock.method(fs, 'readSync', ((fd: number, bytes: Buffer, offset: number, length: number, position: number) => {
        requests.push({ length, allocation: bytes.length });
        try {
          const count = read(fd, bytes, offset, Math.min(length, 4), position);
          if (count) chunks.push(Buffer.from(bytes.subarray(offset, offset + count)));
          if (count && !changed) {
            changed = true;
            const before = fs.statSync(file, { bigint: true });
            // Use the original functions for the fixture writer so accounting
            // covers only the inspected descriptor. Preserve inode and size.
            const writer = open(file, 'r+');
            try { writeFileSync(writer, malformed); } finally { close(writer); }
            fs.utimesSync(file, before.atime, new Date(Number(before.mtimeMs) + 1000));
            evidence = { before, after: fs.statSync(file, { bigint: true }) };
          }
          return count;
        } catch (error) { fixtureFailure = { error }; throw error; }
      }) as typeof fs.readSync);
      syncBuiltinESMExports();
      const result = inspectSkill(file);
      // All assertions and fixture errors stay outside the reader's catch:
      // unreadable must not conceal a failed mutation or mock assertion.
      if (fixtureFailure) throw fixtureFailure.error;
      assert.equal(changed, true);
      assert.equal(chunks[0]?.length, 4);
      assert.ok(evidence);
      assert.equal(evidence.after.dev, evidence.before.dev);
      assert.equal(evidence.after.ino, evidence.before.ino);
      assert.equal(evidence.after.size, evidence.before.size);
      assert.notEqual(evidence.after.mtimeNs, evidence.before.mtimeNs);
      assert.ok(chunks.length > 1);
      assert.deepEqual(Buffer.concat(chunks), malformed);
      assert.ok(malformed.length <= SKILL_METADATA_LIMIT);
      assert.ok(requests.every(({ length, allocation }) => length <= SKILL_METADATA_LIMIT + 1 && allocation <= SKILL_METADATA_LIMIT + 1));
      assert.deepEqual(result, { path: file, ...unreadable });
      assert.equal('verification' in result, false);
      assert.equal(opened.length, 1);
      assert.deepEqual(closed, opened);
    });
  }
});

test('reader rechecks path and descriptor after EOF and never accepts a replaced installed alias', { skip: process.platform === 'win32' }, t => {
  const { root, file } = fixture(t), alias = join(root, 'alias'), second = join(root, 'second');
  writeFileSync(second, fixtureText()); symlinkSync(file, alias);
  const originalRead = fs.readSync; let changed = false;
  t.mock.method(fs, 'readSync', ((fd: any, ...args: any[]) => {
    const count = (originalRead as any)(fd, ...args);
    if (!count && !changed) { changed = true; fs.unlinkSync(alias); symlinkSync(second, alias); }
    return count;
  }) as typeof fs.readSync); syncBuiltinESMExports();
  assert.deepEqual(withoutPath(inspectSkill(alias)), unreadable); assert.equal(changed, true);
});

test('each success/error path closes exactly its opened descriptor with bounded reads and no execution', t => {
  const { file } = fixture(t), originalOpen = fs.openSync, originalClose = fs.closeSync, originalRead = fs.readSync;
  let opened: number[] = [], closed: number[] = [], largestRequest = 0, injectReadError = false;
  t.mock.method(fs, 'openSync', ((...args: any[]) => { const fd = (originalOpen as any)(...args); opened.push(fd); return fd; }) as typeof fs.openSync);
  t.mock.method(fs, 'closeSync', (fd: number) => { closed.push(fd); originalClose(fd); });
  t.mock.method(fs, 'readSync', ((fd: any, bytes: any, offset: any, length: any, position: any) => {
    largestRequest = Math.max(largestRequest, length); assert.ok(bytes.length <= SKILL_METADATA_LIMIT + 1);
    if (injectReadError) throw Object.assign(new Error('private detail'), { code: 'EIO' });
    return (originalRead as any)(fd, bytes, offset, length, position);
  }) as typeof fs.readSync); syncBuiltinESMExports();
  const before = readFileSync(file); opened = []; closed = [];
  assert.deepEqual(withoutPath(inspectSkill(file)), compatible); assert.deepEqual(closed, opened); assert.equal(opened.length, 1);
  injectReadError = true; opened = []; closed = [];
  const failed = inspectSkill(file); assert.deepEqual(withoutPath(failed), unreadable); assert.deepEqual(closed, opened); assert.equal(opened.length, 1);
  assert.ok(largestRequest <= SKILL_METADATA_LIMIT + 1); injectReadError = false;
  assert.deepEqual(readFileSync(file), before); assert.equal(JSON.stringify(failed).includes('private detail'), false);
  // Metadata cannot cause executable, network, instruction or reference calls:
  // inspection only calls the filesystem reader and pure validator.
});

test('raw open permission errors retain their envelope and FIFO replacement cannot reach read', t => {
  const { file } = fixture(t), originalOpen = fs.openSync; let code = 'EACCES';
  t.mock.method(fs, 'openSync', (() => { throw Object.assign(new Error('private detail'), { code }); }) as typeof fs.openSync); syncBuiltinESMExports();
  for (code of ['EACCES', 'EPERM']) assert.deepEqual(withoutPath(inspectSkill(file)), { status: 'permission_denied', code: 'permission_denied' });
  for (code of ['ENOENT', 'ENOTDIR']) assert.deepEqual(withoutPath(inspectSkill(file)), unreadable); // Disappearance after stat is conflicting read evidence.
  code = 'EIO'; assert.deepEqual(withoutPath(inspectSkill(file)), unreadable);
  t.mock.restoreAll(); syncBuiltinESMExports();
  if (process.platform !== 'win32') {
    t.mock.method(fs, 'openSync', ((path: any, ...args: any[]) => { fs.unlinkSync(file); execFileSync('mkfifo', [file]); return (originalOpen as any)(path, ...args); }) as typeof fs.openSync); syncBuiltinESMExports();
    assert.deepEqual(withoutPath(inspectSkill(file)), unreadable);
  }
});


test('inspection does not execute runtimes, fetch references, or write installed state', t => {
  const { file } = fixture(t), before = readFileSync(file); let calls = 0;
  const deny = () => { calls++; throw new Error('forbidden side effect'); };
  for (const method of ['spawn', 'spawnSync', 'execFile', 'execFileSync', 'exec', 'execSync'] as const) t.mock.method(childProcess, method, deny);
  for (const method of ['writeFileSync', 'appendFileSync', 'mkdirSync', 'renameSync', 'unlinkSync'] as const) t.mock.method(fs, method, deny);
  t.mock.method(globalThis, 'fetch', deny); syncBuiltinESMExports();
  assert.deepEqual(withoutPath(inspectSkill(file)), compatible);
  assert.equal(calls, 0); assert.deepEqual(readFileSync(file), before);
});

test('post-EOF growth is conflicting evidence and early descriptor rejection still closes it', t => {
  const { file } = fixture(t), read = fs.readSync, close = fs.closeSync, stat = fs.fstatSync;
  let closed = 0, mutate = true;
  t.mock.method(fs, 'closeSync', (fd: number) => { closed++; close(fd); });
  t.mock.method(fs, 'readSync', ((fd: any, ...args: any[]) => {
    const count = (read as any)(fd, ...args);
    if (!count && mutate) { mutate = false; fs.appendFileSync(file, 'x'); }
    return count;
  }) as typeof fs.readSync); syncBuiltinESMExports();
  assert.deepEqual(withoutPath(inspectSkill(file)), unreadable); assert.equal(closed, 1);
  t.mock.restoreAll(); syncBuiltinESMExports(); closed = 0;
  t.mock.method(fs, 'closeSync', (fd: number) => { closed++; close(fd); });
  t.mock.method(fs, 'fstatSync', ((fd: any, ...args: any[]) => {
    const info = (stat as any)(fd, ...args); return { ...info, isFile: () => false };
  }) as typeof fs.fstatSync); syncBuiltinESMExports();
  assert.deepEqual(withoutPath(inspectSkill(file)), unreadable); assert.equal(closed, 1);
});

// Exact companion Draft35 source9db5420 is a review fixture, never an install pin.
test('complete companion 0.2.1 candidate bytes match the exact reviewed fixture and compiled guard', t => {
  const bytes = readFileSync(new URL('./fixtures/ts-skill-0.2.1-candidate.md', import.meta.url));
  assert.equal(bytes.length, 13930);
  assert.ok(bytes.length <= SKILL_METADATA_LIMIT);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),
    '96d5a0d049f8a4d193703af3583b198a91079d44ae373de34e94a54e2296a4d6');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  assert.equal(VERSION, '0.7.1');
  assert.deepEqual(validateSkillMetadata(text), compatible);
  assert.deepEqual(validateSkillMetadata(text, undefined), compatible);
  assert.deepEqual(validateSkillMetadata(text, '0.3.5'), compatible);
  assert.deepEqual(validateSkillMetadata(text, '0.3.6'), compatible);
  for (const runtime of ['0.3.2', '0.3.3', '0.3.4', '0.3.7', '0.4.1']) {
    assert.deepEqual(validateSkillMetadata(text, runtime), incompatible);
  }
  const { file } = fixture(t); writeFileSync(file, bytes);
  assert.deepEqual(inspectSkill(file), { path: file, ...compatible });
  // Full body remains inert: no interpreter/model/runtime or network is invoked.
});


test('0.5.2 finite row preserves the four exact 0.4.0, 0.5.0 and 0.5.1 profiles', t => {
  const {file}=fixture(t);
  assert.equal(VERSION, '0.7.1');
  for(const values of [fields,{...fields,version:'0.2.0','runtime-full-version':'0.3.2'}, {...fields,version:'0.2.1','runtime-full-version':'0.3.2'},{...fields,version:'0.3.0','runtime-full-version':'0.4.0'}]){
    const text=fixtureText(values);
    assert.deepEqual(validateSkillMetadata(text,'0.4.0'),compatible);
    assert.deepEqual(validateSkillMetadata(text,'0.5.0'),compatible);
    assert.deepEqual(validateSkillMetadata(text,'0.5.1'),compatible);
    assert.deepEqual(validateSkillMetadata(text,'0.5.2'),compatible);
    assert.deepEqual(validateSkillMetadata(text,'0.6.0'),compatible);
    assert.deepEqual(validateSkillMetadata(text,'0.6.1'),compatible);
    assert.deepEqual(validateSkillMetadata(text,'0.6.2'),compatible);
    assert.deepEqual(validateSkillMetadata(text,'0.7.0'),compatible);
    assert.deepEqual(validateSkillMetadata(text,'0.7.1'),compatible);
    assert.deepEqual(validateSkillMetadata(text),compatible);
    assert.deepEqual(validateSkillMetadata(text,undefined),compatible);
    writeFileSync(file,text);assert.deepEqual(inspectSkill(file),{path:file,...compatible});
    for(const runtime of ['0.3.7','0.4.1','0.5.3','0.6.3'])assert.deepEqual(validateSkillMetadata(text,runtime),incompatible);
    for(const runtime of [null,{},0,'','0.4.0-preview.1','00.4.0','0.5.0-preview.1','00.5.0','0.5.1-preview.1','00.5.1','0.5.2-preview.1','00.5.2','0.6.0-preview.1','00.6.0','0.6.1-preview.1','00.6.1','0.6.2-preview.1','00.6.2','0.7.0-preview.1','00.7.0'])assert.deepEqual(validateSkillMetadata(text,runtime),missing);
    for(const key of Object.keys(values)){
      assert.deepEqual(validateSkillMetadata(fixtureText({...values,[key]:'unsupported'})),incompatible,key);
      const omitted={...values} as Record<string,string>;delete omitted[key];assert.deepEqual(validateSkillMetadata(fixtureText(omitted)),missing,key);
      const line=`  ${key}: "${(values as Record<string,string>)[key]}"`;
      for(const duplicate of [line,`  ${key}: "different"`])assert.deepEqual(validateSkillMetadata(text.replace(line,`${line}\n${duplicate}`)),missing,key);
      assert.deepEqual(validateSkillMetadata(text.replace(line,`  ${key}: []`)),missing,key);
    }
    assert.deepEqual(validateSkillMetadata(fixtureText(values,'session-peer')),incompatible);
    assert.deepEqual(validateSkillMetadata(text.replace('metadata:','metadata: []')),missing);
  }
  // Exact profile support does not publish the companion candidate or its pin.
  for (const version of ['0.3.1', '0.4.0']) assert.deepEqual(validateSkillMetadata(fixtureText({...fields,version,'runtime-full-version':'0.4.0'})),incompatible);
  assert.deepEqual(validateSkillMetadata(fixtureText({...fields,version:'0.3.0','runtime-full-version':'0.5.0'})),incompatible);
  const proposed=fixtureText({...fields,version:'0.3.0','runtime-full-version':'0.4.0'});
  for(const runtime of ['0.3.2','0.3.3','0.3.4','0.3.5','0.3.6'])assert.deepEqual(validateSkillMetadata(proposed,runtime),incompatible);
  assert.deepEqual(validateSkillMetadata(proposed),compatible);
  assert.deepEqual(validateSkillMetadata(proposed,undefined),compatible);
  writeFileSync(file,proposed);assert.deepEqual(inspectSkill(file),{path:file,...compatible});
});


// Companion PR37 b8ff909 is an immutable review checkpoint, not an install pin.
test('complete 0.3.0 companion candidate bytes match exact review and the 0.4.0, 0.5.0, 0.5.1, 0.5.2, 0.6.0, 0.6.1, 0.6.2, 0.7.0 and 0.7.1 guards', t=>{
  const bytes=readFileSync(new URL('./fixtures/ts-skill-0.3.0-candidate.md',import.meta.url));
  assert.equal(bytes.length,20162);assert.ok(bytes.length<=SKILL_METADATA_LIMIT);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),'1ae3690cb5d03777bf448cf06496fed27e4a9329deb03741d6d956a3b13c5ed4');
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);assert.equal(VERSION, '0.7.1');
  assert.deepEqual(validateSkillMetadata(text),compatible);
  assert.deepEqual(validateSkillMetadata(text,undefined),compatible);
  assert.deepEqual(validateSkillMetadata(text,'0.4.0'),compatible);
  assert.deepEqual(validateSkillMetadata(text,'0.5.0'),compatible);
  assert.deepEqual(validateSkillMetadata(text,'0.5.1'),compatible);
  assert.deepEqual(validateSkillMetadata(text,'0.5.2'),compatible);
  assert.deepEqual(validateSkillMetadata(text,'0.6.0'),compatible);
  assert.deepEqual(validateSkillMetadata(text,'0.6.1'),compatible);
  assert.deepEqual(validateSkillMetadata(text,'0.6.2'),compatible);
  assert.deepEqual(validateSkillMetadata(text,'0.7.0'),compatible);
  assert.deepEqual(validateSkillMetadata(text,'0.7.1'),compatible);
  const {file}=fixture(t);writeFileSync(file,bytes);assert.deepEqual(inspectSkill(file),{path:file,...compatible});
  for(const runtime of ['0.3.2','0.3.3','0.3.4','0.3.5','0.3.6','0.3.7','0.4.1','0.5.3','0.6.3','0.7.2'])assert.deepEqual(validateSkillMetadata(text,runtime),incompatible);
  for(const runtime of [null,{},0,'','0.4.0-preview.1','00.4.0','0.5.0-preview.1','00.5.0','0.5.1-preview.1','00.5.1','0.5.2-preview.1','00.5.2','0.6.0-preview.1','00.6.0','0.6.1-preview.1','00.6.1','0.6.2-preview.1','00.6.2','0.7.0-preview.1','00.7.0'])assert.deepEqual(validateSkillMetadata(text,runtime),missing);
  // Only bounded metadata is interpreted; candidate body instructions stay inert.
});


test('0.7.1 compiled finite row retains exact profiles and every historical runtime boundary', t => {
  const { file } = fixture(t);
  assert.equal(VERSION, '0.7.1');
  const known = [
    fields,
    { ...fields, version: '0.2.0', 'runtime-full-version': '0.3.2' },
    { ...fields, version: '0.2.1', 'runtime-full-version': '0.3.2' },
    { ...fields, version: '0.3.0', 'runtime-full-version': '0.4.0' },
  ];
  const rows: [string, string[]][] = [
    ['0.3.2', ['0.1.0']], ['0.3.3', ['0.1.0', '0.2.0']], ['0.3.4', ['0.1.0', '0.2.0']],
    ['0.3.5', ['0.1.0', '0.2.0', '0.2.1']], ['0.3.6', ['0.1.0', '0.2.0', '0.2.1']],
    ...['0.4.0', '0.5.0', '0.5.1', '0.5.2', '0.6.0', '0.6.1', '0.6.2', '0.7.0', '0.7.1'].map(runtime =>
      [runtime, ['0.1.0', '0.2.0', '0.2.1', '0.3.0']] as [string, string[]]),
  ];
  for (const profile of known) {
    const text = fixtureText(profile);
    for (const [runtime, accepted] of rows) {
      assert.deepEqual(validateSkillMetadata(text, runtime), accepted.includes(profile.version) ? compatible : incompatible,
        `${runtime}/${profile.version}`);
    }
    assert.deepEqual(validateSkillMetadata(text), compatible);
    assert.deepEqual(validateSkillMetadata(text, undefined), compatible);
    writeFileSync(file, text); assert.deepEqual(inspectSkill(file), { path: file, ...compatible });
    for (const runtime of ['0.3.7', '0.4.1', '0.5.3', '0.6.3', '0.7.2', '1.0.0']) {
      assert.deepEqual(validateSkillMetadata(text, runtime), incompatible);
    }
    for (const runtime of [null, {}, 0, '', '0.6.0-preview.1', '00.6.0', '0.6.1-preview.1', '00.6.1', '0.6.2-preview.1', '00.6.2', '0.7.0-preview.1', '00.7.0', '0.7.1-preview.1', '00.7.1']) {
      assert.deepEqual(validateSkillMetadata(text, runtime), missing);
    }
    for (const key of Object.keys(profile)) {
      assert.deepEqual(validateSkillMetadata(fixtureText({ ...profile, [key]: 'unsupported' })), incompatible, key);
      const omitted = { ...profile } as Record<string, string>; delete omitted[key];
      assert.deepEqual(validateSkillMetadata(fixtureText(omitted)), missing, key);
    }
  }
  assert.deepEqual(validateSkillMetadata(fixtureText({ ...fields, version: '0.3.1', 'runtime-full-version': '0.4.0' })), incompatible);
  assert.deepEqual(validateSkillMetadata(fixtureText({ ...fields, version: '0.3.0', 'runtime-full-version': '0.6.0' })), incompatible);
});
