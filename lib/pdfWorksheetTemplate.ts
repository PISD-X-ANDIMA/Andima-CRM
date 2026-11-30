export interface PdfKeyValue {
  label: string;
  value: string;
}

export interface PdfTableRow {
  no?: string;
  item: string;
  detail?: string;
}

export interface PdfSection {
  title: string;
  rows?: PdfTableRow[];
  detailHeader?: string;
  paragraphs?: string[];
}

export interface WorksheetPdfOptions {
  fileName: string;
  subtitle: string;
  leftMeta: PdfKeyValue[];
  rightMeta: PdfKeyValue[];
  companyHighlight?: string;
  sections: PdfSection[];
  roleName?: string;
  createdBy?: string;
  closingText?: string;
}

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const BOX_X = 34;
const BOX_W = PAGE_W - BOX_X * 2;
const BOX_TOP = 805;
const BOX_BOTTOM = 94;
const CONTENT_LEFT = BOX_X + 10;
const CONTENT_RIGHT = BOX_X + BOX_W - 10;

// Approximate Helvetica character width ratio for centering/right-aligning without external font metrics.
function estimateWidth(text: string, fontSize: number, bold = false): number {
  let units = 0;
  for (const ch of text) {
    if ("iIl1.,:;|!' ".includes(ch)) units += 0.28;
    else if ("fjrt()[]{}".includes(ch)) units += 0.34;
    else if ("MWmw@%".includes(ch)) units += 0.78;
    else if (ch >= "A" && ch <= "Z") units += 0.64;
    else units += 0.52;
  }
  return units * fontSize * (bold ? 1.05 : 1);
}

export function sanitizePdfText(input: string): string {
  return (input || "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2022/g, "-")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapePdfString(str: string): string {
  return str.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

export function wrapPdfText(text: string, maxWidthPt: number, fontSize: number, bold = false): string[] {
  const rawParagraphs = (text || "").split(/\r?\n/);
  const lines: string[] = [];

  for (const raw of rawParagraphs) {
    const clean = sanitizePdfText(raw);
    if (!clean) {
      lines.push("");
      continue;
    }
    const words = clean.split(" ");
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (estimateWidth(candidate, fontSize, bold) <= maxWidthPt) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        if (estimateWidth(word, fontSize, bold) <= maxWidthPt) {
          current = word;
        } else {
          // Break oversized tokens (e.g. URLs or long IDs) cleanly inside bounds.
          let chunk = "";
          for (const ch of word) {
            if (estimateWidth(chunk + ch, fontSize, bold) <= maxWidthPt) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) lines.push(current);
  }

  return lines.length > 0 ? lines : ["-"];
}

function drawText(
  ops: string[],
  text: string,
  x: number,
  y: number,
  size: number,
  bold = false,
  align: "left" | "center" | "right" = "left"
) {
  const clean = sanitizePdfText(text);
  const w = estimateWidth(clean, size, bold);
  const drawX = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
  const font = bold ? "/F2" : "/F1";
  ops.push(`BT ${font} ${size} Tf 0 0 0 rg ${drawX.toFixed(2)} ${y.toFixed(2)} Td (${escapePdfString(clean)}) Tj ET`);
}

function drawLine(ops: string[], x1: number, y1: number, x2: number, y2: number, width = 0.6) {
  ops.push(`${width} w 0 0 0 RG ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
}

function formatRoleLabel(role?: string): string {
  const clean = sanitizePdfText(role || "");
  if (!clean || clean === "-") return "-";
  return clean.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function drawFrameAndCompanyHeader(ops: string[], subtitle: string, closingText: string, roleName: string, createdBy: string): number {
  ops.push(`0.8 w 0 0 0 RG ${BOX_X} ${BOX_BOTTOM} ${BOX_W.toFixed(2)} ${(BOX_TOP - BOX_BOTTOM).toFixed(2)} re S`);

  const centerX = PAGE_W / 2;
  drawText(ops, "PT. ANDIMA TRANSPORTINDO", centerX, 785, 13, true, "center");
  drawText(ops, "Gedung Menara MTH Lantai 6 Suite 604 Jl.MT Haryono Kav.23", centerX, 771, 8.5, false, "center");
  drawText(ops, "Jakarta Selatan 12820", centerX, 759, 8.5, false, "center");
  drawText(ops, subtitle, centerX, 747, 8.5, false, "center");

  drawLine(ops, BOX_X, 738, BOX_X + BOX_W, 738, 0.7);

  // Bottom inside-frame closing line and outside-frame Role / Created By block.
  drawLine(ops, BOX_X, BOX_BOTTOM + 20, BOX_X + BOX_W, BOX_BOTTOM + 20, 0.7);
  drawText(ops, closingText, centerX, BOX_BOTTOM + 7, 8, true, "center");

  drawText(ops, "Role", BOX_X + 2, BOX_BOTTOM - 16, 8, true);
  drawText(ops, ":", BOX_X + 56, BOX_BOTTOM - 16, 8, false);
  drawText(ops, formatRoleLabel(roleName), BOX_X + 62, BOX_BOTTOM - 16, 8, false);
  drawText(ops, "Created By", BOX_X + 2, BOX_BOTTOM - 28, 8, true);
  drawText(ops, ":", BOX_X + 56, BOX_BOTTOM - 28, 8, false);
  drawText(ops, createdBy || "-", BOX_X + 62, BOX_BOTTOM - 28, 8, false);

  return 724;
}

export function buildWorksheetPdfBytes(options: WorksheetPdfOptions): Uint8Array {
  const closingText = options.closingText || "Terima Kasih Atas Kerjasamanya";
  const roleName = options.roleName || "-";
  const createdBy = options.createdBy || "-";

  const pageOps: string[][] = [];
  let ops: string[] = [];
  const startPage = () => {
    ops = [];
    pageOps.push(ops);
    return drawFrameAndCompanyHeader(ops, options.subtitle, closingText, roleName, createdBy);
  };

  let y = startPage();

  // 2-column metadata block matching worksheet_Example_AENAT header.
  const leftLabelX = CONTENT_LEFT;
  const leftColonX = CONTENT_LEFT + 108;
  const leftValueX = CONTENT_LEFT + 114;
  const leftMaxW = 140;

  const rightLabelX = CONTENT_LEFT + 266;
  const rightColonX = CONTENT_LEFT + 340;
  const rightValueX = CONTENT_LEFT + 346;
  const rightMaxW = CONTENT_RIGHT - rightValueX;

  const drawMetaColumn = (items: PdfKeyValue[], lx: number, cx: number, vx: number, maxW: number, startY: number): number => {
    let curY = startY;
    for (const item of items) {
      drawText(ops, item.label, lx, curY, 8, true);
      drawText(ops, ":", cx, curY, 8, false);
      const wrapped = wrapPdfText(item.value || "-", maxW, 8, false);
      for (let i = 0; i < wrapped.length; i++) {
        drawText(ops, wrapped[i], vx, curY - i * 10.5, 8, false);
      }
      curY -= Math.max(1, wrapped.length) * 11.5;
    }
    return curY;
  };

  const leftEndY = drawMetaColumn(options.leftMeta, leftLabelX, leftColonX, leftValueX, leftMaxW, y);
  const rightEndY = drawMetaColumn(options.rightMeta, rightLabelX, rightColonX, rightValueX, rightMaxW, y);
  y = Math.min(leftEndY, rightEndY) - 2;

  if (options.companyHighlight) {
    drawText(ops, options.companyHighlight, CONTENT_RIGHT, y, 8.5, true, "right");
    y -= 10;
  }

  drawLine(ops, BOX_X, y, BOX_X + BOX_W, y, 0.8);
  y -= 16;

  const minBodyY = BOX_BOTTOM + 30;
  const ensureSpace = (needed: number) => {
    if (y - needed < minBodyY) {
      y = startPage();
    }
  };

  for (const section of options.sections) {
    ensureSpace(34);
    drawText(ops, section.title, CONTENT_LEFT, y, 9, true);
    y -= 13;

    if (section.rows && section.rows.length > 0) {
      const detailColX = CONTENT_RIGHT;
      const itemX = CONTENT_LEFT + 24;
      const itemMaxW = 340;

      drawText(ops, "No", CONTENT_LEFT, y, 8, true);
      drawText(ops, "Item", itemX, y, 8, true);
      if (section.detailHeader) {
        drawText(ops, section.detailHeader, detailColX, y, 8, true, "right");
      }
      y -= 5;
      drawLine(ops, CONTENT_LEFT, y, CONTENT_RIGHT, y, 0.5);
      y -= 12;

      section.rows.forEach((row, idx) => {
        const itemLines = wrapPdfText(row.item, itemMaxW, 8, false);
        const needed = itemLines.length * 10.5 + 6;
        ensureSpace(needed);

        drawText(ops, row.no ?? String(idx + 1), CONTENT_LEFT, y, 8, false);
        for (let i = 0; i < itemLines.length; i++) {
          drawText(ops, itemLines[i], itemX, y - i * 10.5, 8, false);
        }
        if (row.detail) {
          drawText(ops, row.detail, detailColX, y, 8, true, "right");
        }
        y -= Math.max(1, itemLines.length) * 10.5 + 4;
      });
      y -= 6;
    }

    if (section.paragraphs && section.paragraphs.length > 0) {
      const maxW = CONTENT_RIGHT - CONTENT_LEFT;
      for (const para of section.paragraphs) {
        const lines = wrapPdfText(para, maxW, 8.5, false);
        for (const line of lines) {
          ensureSpace(13);
          if (line) drawText(ops, line, CONTENT_LEFT, y, 8.5, false);
          y -= 11.5;
        }
        y -= 4;
      }
    }
  }

  // Assemble PDF-1.4 document with Helvetica (F1) and Helvetica-Bold (F2).
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let cursor = 0;

  const pushStr = (str: string) => {
    const bytes = encoder.encode(str);
    chunks.push(bytes);
    cursor += bytes.length;
  };
  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    cursor += bytes.length;
  };

  pushStr("%PDF-1.4\n");

  const startObj = (id: number) => {
    offsets[id] = cursor;
    pushStr(`${id} 0 obj\n`);
  };

  const pageCount = pageOps.length;
  const pageIds = pageOps.map((_, idx) => 5 + idx * 2);

  startObj(1);
  pushStr("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  startObj(2);
  pushStr(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageCount} >>\nendobj\n`);

  startObj(3);
  pushStr("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n");

  startObj(4);
  pushStr("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n");

  for (let i = 0; i < pageCount; i++) {
    const pageId = 5 + i * 2;
    const contentId = pageId + 1;
    const streamBytes = encoder.encode(pageOps[i].join("\n"));

    startObj(pageId);
    pushStr(
      `<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Contents ${contentId} 0 R >>\nendobj\n`
    );

    startObj(contentId);
    pushStr(`<< /Length ${streamBytes.length} >>\nstream\n`);
    pushBytes(streamBytes);
    pushStr("\nendstream\nendobj\n");
  }

  const totalObjs = 5 + pageCount * 2;
  const xrefOffset = cursor;
  const pad = (n: number) => String(n).padStart(10, "0");
  let xref = `xref\n0 ${totalObjs}\n0000000000 65535 f \n`;
  for (let id = 1; id < totalObjs; id++) {
    xref += `${pad(offsets[id])} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  pushStr(xref + trailer);

  const out = new Uint8Array(cursor);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}

export function downloadWorksheetPdf(options: WorksheetPdfOptions): void {
  const bytes = buildWorksheetPdfBytes(options);
  const blob = new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = options.fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
