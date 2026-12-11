/**
 * Minimal dependency-free PDF generator for text receipts.
 * Produces a valid multi-page PDF with Helvetica text lines.
 */

export interface PdfLine {
  text: string;
  size?: number;
  bold?: boolean;
}

/** First baseline position (top) and lowest allowed baseline (bottom margin). */
const PAGE_TOP = 750;
const PAGE_BOTTOM = 54;

/** Escapes a string for a PDF literal string and reduces it to printable ASCII. */
function escapePdfText(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function pageStream(lines: PdfLine[]): Buffer {
  const commands: string[] = [];
  let y = PAGE_TOP;
  for (const line of lines) {
    const size = line.size ?? 11;
    const font = line.bold ? 'F2' : 'F1';
    commands.push(
      `BT /${font} ${size} Tf 1 0 0 1 54 ${y.toFixed(0)} Tm (${escapePdfText(line.text)}) Tj ET`,
    );
    y -= size + 6;
  }
  return Buffer.from(commands.join('\n'), 'latin1');
}

/**
 * Builds a PDF document from text lines (chunked into pages).
 */
export function generateTextPdf(lines: PdfLine[]): Buffer {
  // Height-aware pagination: a page holds lines while their baseline
  // stays at or above the bottom margin. Fixed line-count chunking ran
  // large-font lines off the bottom of the page.
  const pages: PdfLine[][] = [];
  let current: PdfLine[] = [];
  let y = PAGE_TOP;
  for (const line of lines) {
    const size = line.size ?? 11;
    if (current.length > 0 && y - size < PAGE_BOTTOM) {
      pages.push(current);
      current = [];
      y = PAGE_TOP;
    }
    current.push(line);
    y -= size + 6;
  }
  if (current.length > 0 || pages.length === 0) pages.push(current);

  // Object layout: 1 catalog, 2 pages, then per page: page obj + content obj, fonts last.
  const objects: Buffer[] = [];
  const pageObjectIds: number[] = [];
  const contentObjectIds: number[] = [];
  let nextId = 3;
  for (let i = 0; i < pages.length; i += 1) {
    pageObjectIds.push(nextId);
    contentObjectIds.push(nextId + 1);
    nextId += 2;
  }
  const regularFontId = nextId;
  const boldFontId = nextId + 1;

  const kids = pageObjectIds.map((id) => `${id} 0 R`).join(' ');
  objects.push(Buffer.from('<< /Type /Catalog /Pages 2 0 R >>', 'latin1'));
  objects.push(Buffer.from(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`, 'latin1'));

  pages.forEach((pageLines, idx) => {
    const content = pageStream(pageLines);
    objects.push(
      Buffer.from(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contentObjectIds[idx]} 0 R /Resources << /Font << /F1 ${regularFontId} 0 R /F2 ${boldFontId} 0 R >> >> >>`,
        'latin1',
      ),
    );
    objects.push(
      Buffer.concat([
        Buffer.from(`<< /Length ${content.length} >>\nstream\n`, 'latin1'),
        content,
        Buffer.from('\nendstream', 'latin1'),
      ]),
    );
  });

  objects.push(Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', 'latin1'));
  objects.push(Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>', 'latin1'));

  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n', 'latin1')];
  const offsets: number[] = [];
  let position = chunks[0].length;
  objects.forEach((obj, idx) => {
    offsets.push(position);
    const header = Buffer.from(`${idx + 1} 0 obj\n`, 'latin1');
    const footer = Buffer.from('\nendobj\n', 'latin1');
    chunks.push(header, obj, footer);
    position += header.length + obj.length + footer.length;
  });

  const xref = Buffer.from(
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets
      .map((off) => `${String(off).padStart(10, '0')} 00000 n \n`)
      .join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${position}\n%%EOF\n`,
    'latin1',
  );
  chunks.push(xref);
  return Buffer.concat(chunks);
}
