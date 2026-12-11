import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { LocalStorageProvider } from './local-storage.provider';

describe('LocalStorageProvider', () => {
  let baseDir: string;
  let provider: LocalStorageProvider;

  before(async () => {
    baseDir = await fs.mkdtemp(path.join(os.tmpdir(), 'garba-storage-test-'));
    provider = new LocalStorageProvider(baseDir);
  });

  after(async () => {
    await fs.rm(baseDir, { recursive: true, force: true });
  });

  it('round-trips Buffers and strings through nested keys', async () => {
    await provider.putObject('receipts/GRB-TEST.json', Buffer.from('{"ok":true}'));
    const read = await provider.getObject('receipts/GRB-TEST.json');
    assert.equal(read?.toString('utf8'), '{"ok":true}');

    await provider.putObject('notes.txt', 'plain text body');
    assert.equal((await provider.getObject('notes.txt'))?.toString('utf8'), 'plain text body');
    assert.equal(provider.getProviderName(), 'local');
  });

  it('reports existence and deletes idempotently', async () => {
    await provider.putObject('a/b.txt', 'x');
    assert.equal(await provider.exists('a/b.txt'), true);
    await provider.deleteObject('a/b.txt');
    assert.equal(await provider.exists('a/b.txt'), false);
    await provider.deleteObject('a/b.txt'); // second delete must not throw
    await provider.deleteObject('never/existed.txt');
  });

  it('returns null (not an exception) for missing objects', async () => {
    assert.equal(await provider.getObject('missing/none.txt'), null);
    assert.equal(await provider.exists('missing/none.txt'), false);
  });

  it('rejects directory traversal keys on every operation', async () => {
    const escapes = ['../evil.txt', 'a/../../evil.txt', 'receipts/../../../evil.txt', '..'];
    for (const key of escapes) {
      await assert.rejects(() => provider.putObject(key, 'x'), /outside base directory/, key);
      await assert.rejects(() => provider.getObject(key), /outside base directory/, key);
      await assert.rejects(() => provider.exists(key), /outside base directory/, key);
      await assert.rejects(() => provider.deleteObject(key), /outside base directory/, key);
    }
    // And nothing was written outside the base directory.
    await assert.rejects(() => fs.access(path.join(baseDir, '..', 'evil.txt')));
  });

  it('treats leading-slash keys as relative to the base directory', async () => {
    await provider.putObject('/receipts/leading.json', 'inside');
    const onDisk = await fs.readFile(path.join(baseDir, 'receipts', 'leading.json'), 'utf8');
    assert.equal(onDisk, 'inside');
  });

  it('overwrites existing objects at the same key', async () => {
    await provider.putObject('version.txt', 'one');
    await provider.putObject('version.txt', 'two');
    assert.equal((await provider.getObject('version.txt'))?.toString('utf8'), 'two');
  });
});
