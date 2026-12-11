import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { generateTextPdf, type PdfLine } from './pdf.util';

function text(pdf: Buffer): string {
  return pdf.toString('latin1');
}

function pageCount(pdf: Buffer): number {
  const m = /\/Count (\d+)/.exec(text(pdf));
  assert.ok(m, 'page tree /Count missing');
  return Number(m[1]);
}

/** All text-matrix Y positions used in content streams. */
function textYPositions(pdf: Buffer): number[] {
  const ys: number[] = [];
  for (const m of text(pdf).matchAll(/1 0 0 1 54 (-?\d+) Tm/g)) ys.push(Number(m[1]));
  return ys;
}

function assertXrefValid(pdf: Buffer): void {
  const s = text(pdf);
  const startxref = /startxref\n(\d+)\n%%EOF/.exec(s);
  assert.ok(startxref, 'startxref missing');
  const xrefPos = Number(startxref[1]);
  assert.equal(s.slice(xrefPos, xrefPos + 4), 'xref');
  const header = /^xref\n0 (\d+)\n/.exec(s.slice(xrefPos));
  assert.ok(header, 'xref header malformed');
  const count = Number(header[1]);
  const lines = s.slice(xrefPos).split('\n');
  // lines[0]='xref', lines[1]='0 N', then one entry per object starting at index 2.
  for (let i = 1; i < count; i += 1) {
    const entry = lines[2 + i];
    const offset = Number(entry.slice(0, 10));
    assert.equal(
      s.slice(offset, offset + `${i} 0 obj`.length),
      `${i} 0 obj`,
      `xref offset for object ${i}`,
    );
  }
}

const lines = (n: number, size = 11): PdfLine[] =>
  Array.from({ length: n }, (_, i) => ({ text: `Line ${i + 1}`, size }));

describe('generateTextPdf', () => {
  it('produces a structurally valid PDF (signature, xref offsets, EOF)', () => {
    const pdf = generateTextPdf([{ text: 'Hello temple' }]);
    assert.equal(text(pdf).slice(0, 8), '%PDF-1.4');
    assert.ok(text(pdf).trimEnd().endsWith('%%EOF'));
    assertXrefValid(pdf);
  });

  it('produces one page for empty input instead of zero pages', () => {
    assert.equal(pageCount(generateTextPdf([])), 1);
    assertXrefValid(generateTextPdf([]));
  });

  it('escapes literal-string metacharacters and folds non-ASCII to ?', () => {
    const pdf = text(generateTextPdf([{ text: 'a\\b(c)d ₹e' }]));
    assert.ok(pdf.includes('a\\\\b\\(c\\)d ?e'), pdf.slice(pdf.indexOf('BT'), pdf.indexOf('BT') + 120));
  });

  it('switches to the bold font resource for bold lines', () => {
    const pdf = text(generateTextPdf([{ text: 'Title', bold: true }, { text: 'Body' }]));
    assert.ok(pdf.includes('BT /F2'));
    assert.ok(pdf.includes('BT /F1'));
  });

  it('paginates long receipts across multiple pages with valid xref', () => {
    const pdf = generateTextPdf(lines(120));
    assert.ok(pageCount(pdf) >= 2);
    assertXrefValid(pdf);
    assert.ok(text(pdf).includes('Line 120'));
  });

  it('keeps every text line inside the printable page area (large fonts do not run off-page)', () => {
    // 44 lines at size 20 need 44*26 = 1144pt of vertical space on a
    // 792pt page starting at y=750 — naive fixed-count pagination would
    // draw the tail off-page (negative Y). Pagination must be height-aware.
    const pdf = generateTextPdf(lines(44, 20));
    const ys = textYPositions(pdf);
    assert.equal(ys.length, 44);
    assert.ok(ys.every((y) => y >= 40 && y <= 750), `y range: ${Math.min(...ys)}..${Math.max(...ys)}`);
    assert.ok(pageCount(pdf) >= 2, 'large-font overflow must flow to a second page');
    assertXrefValid(pdf);
  });

  it('keeps mixed-size lines inside the printable area too', () => {
    const mixed: PdfLine[] = [
      { text: 'Big title', size: 22, bold: true },
      ...lines(60, 11),
      { text: 'Footer note', size: 16 },
    ];
    const pdf = generateTextPdf(mixed);
    const ys = textYPositions(pdf);
    assert.equal(ys.length, mixed.length);
    assert.ok(ys.every((y) => y >= 40 && y <= 750), `min y=${Math.min(...ys)}`);
    assertXrefValid(pdf);
  });
});
