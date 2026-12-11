import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { createSolidPng } from './png.util';
import { crc32 } from './zip.util';

interface Chunk {
  type: string;
  data: Buffer;
}

function readChunks(png: Buffer): Chunk[] {
  assert.deepEqual(
    [...png.subarray(0, 8)],
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    'PNG signature',
  );
  const chunks: Chunk[] = [];
  let offset = 8;
  while (offset < png.length) {
    const len = png.readUInt32BE(offset);
    const type = png.toString('ascii', offset + 4, offset + 8);
    const data = png.subarray(offset + 8, offset + 8 + len);
    const storedCrc = png.readUInt32BE(offset + 8 + len);
    assert.equal(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])), storedCrc, `CRC ${type}`);
    chunks.push({ type, data: Buffer.from(data) });
    offset += 12 + len;
  }
  assert.equal(offset, png.length, 'chunks must exactly tile the file');
  return chunks;
}

describe('createSolidPng', () => {
  it('emits IHDR/IDAT/IEND with correct dimensions and true-colour settings', () => {
    const png = createSolidPng(7, [10, 20, 30]);
    const chunks = readChunks(png);
    assert.deepEqual(
      chunks.map((c) => c.type),
      ['IHDR', 'IDAT', 'IEND'],
    );
    const ihdr = chunks[0].data;
    assert.equal(ihdr.readUInt32BE(0), 7);
    assert.equal(ihdr.readUInt32BE(4), 7);
    assert.equal(ihdr[8], 8); // bit depth
    assert.equal(ihdr[9], 2); // colour type RGB
    assert.equal(chunks[2].data.length, 0);
  });

  it('fills every pixel with the requested RGB (filter byte 0 per row)', () => {
    const size = 3;
    const png = createSolidPng(size, [200, 100, 50]);
    const idat = readChunks(png).find((c) => c.type === 'IDAT')!;
    const raw = inflateSync(idat.data);
    const rowLength = 1 + size * 3;
    assert.equal(raw.length, rowLength * size);
    for (let y = 0; y < size; y += 1) {
      assert.equal(raw[y * rowLength], 0);
      for (let x = 0; x < size; x += 1) {
        const i = y * rowLength + 1 + x * 3;
        assert.deepEqual([raw[i], raw[i + 1], raw[i + 2]], [200, 100, 50]);
      }
    }
  });

  it('distinguishes colours (different RGB -> different bytes)', () => {
    assert.notDeepEqual(
      createSolidPng(2, [255, 0, 0]),
      createSolidPng(2, [0, 0, 255]),
    );
  });

  it('handles the 1x1 minimum size', () => {
    const chunks = readChunks(createSolidPng(1, [0, 0, 0]));
    const raw = inflateSync(chunks[1].data);
    assert.deepEqual([...raw], [0, 0, 0, 0]);
  });
});
