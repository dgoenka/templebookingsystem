import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { crc32, createStoredZip } from './zip.util';

describe('crc32', () => {
  it('matches published CRC-32 check vectors', () => {
    assert.equal(crc32(Buffer.alloc(0)), 0);
    assert.equal(crc32(Buffer.from('123456789', 'ascii')), 0xcbf43926);
    assert.equal(crc32(Buffer.from('hello', 'ascii')), 0x3610a686);
    assert.equal(
      crc32(Buffer.from('The quick brown fox jumps over the lazy dog', 'ascii')),
      0x414fa339,
    );
  });
});

/** Minimal ZIP reader for STORE archives produced by createStoredZip. */
function readStoredZip(buf: Buffer) {
  const entries: Array<{ name: string; data: Buffer; crc: number; flags: number }> = [];
  let offset = 0;
  while (offset < buf.length) {
    const sig = buf.readUInt32LE(offset);
    if (sig === 0x02014b50) break; // central directory starts here
    assert.equal(sig, 0x04034b50, `local header sig at ${offset}`);
    const flags = buf.readUInt16LE(offset + 6);
    const crc = buf.readUInt32LE(offset + 14);
    const compSize = buf.readUInt32LE(offset + 18);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLen + extraLen;
    entries.push({
      name: buf.toString('utf8', nameStart, nameStart + nameLen),
      data: Buffer.from(buf.subarray(dataStart, dataStart + compSize)),
      crc,
      flags,
    });
    offset = dataStart + compSize;
  }
  // Central directory + EOCD must agree with what was read locally.
  const eocd = buf.length - 22;
  assert.equal(buf.readUInt32LE(eocd), 0x06054b50);
  assert.equal(buf.readUInt16LE(eocd + 8), entries.length);
  assert.equal(buf.readUInt16LE(eocd + 10), entries.length);
  assert.equal(buf.readUInt32LE(eocd + 16), offset);
  return entries;
}

describe('createStoredZip', () => {
  it('round-trips entry names and contents through a standards-shaped archive', () => {
    const zip = createStoredZip([
      { name: 'pass.json', data: Buffer.from('{"a":1}', 'utf8') },
      { name: 'icon.png', data: Buffer.from([0x89, 0x50, 0x4e, 0x47]) },
      { name: 'empty.txt', data: Buffer.alloc(0) },
    ]);
    const entries = readStoredZip(zip);
    assert.equal(entries.length, 3);
    assert.equal(entries[0].name, 'pass.json');
    assert.equal(entries[0].data.toString('utf8'), '{"a":1}');
    assert.deepEqual([...entries[1].data], [0x89, 0x50, 0x4e, 0x47]);
    assert.equal(entries[2].data.length, 0);
    for (const e of entries) assert.equal(crc32(e.data), e.crc, `crc for ${e.name}`);
  });

  it('marks filenames UTF-8 (flag 0x0800) so non-ASCII names survive', () => {
    const zip = createStoredZip([{ name: 'héllo-🪔.txt', data: Buffer.from('x') }]);
    const [entry] = readStoredZip(zip);
    assert.equal(entry.name, 'héllo-🪔.txt');
    assert.equal(entry.flags & 0x0800, 0x0800);
  });

  it('produces a bare 22-byte end-of-central-directory record for no entries', () => {
    const zip = createStoredZip([]);
    assert.equal(zip.length, 22);
    assert.equal(zip.readUInt32LE(0), 0x06054b50);
    assert.equal(zip.readUInt16LE(8), 0);
  });
});
