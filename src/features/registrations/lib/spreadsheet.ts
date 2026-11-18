import { strToU8, Zip, ZipDeflate } from "fflate";

/**
 * A text cell a spreadsheet could read as a formula (`=`, `+`, `-`, `@`, and the tab
 * and carriage return some programs strip first). Exported data is participant input,
 * so it must never execute.
 */
export function looksLikeFormula(value: string): boolean {
  return /^[=+\-@\t\r]/.test(value);
}

/** A CSV field: a formula-like value gets a leading apostrophe, then RFC 4180 quoting. */
export function csvField(value: string): string {
  const safe = looksLikeFormula(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** One CSV line, CRLF-terminated (RFC 4180, as Excel expects). */
export function csvLine(cells: readonly string[]): string {
  return `${cells.map(csvField).join(",")}\r\n`;
}

/** UTF-8 byte order mark: without it Excel reads Arabic text as Latin-1. */
export const CSV_BOM = "﻿";

/** Characters XML 1.0 forbids (control characters other than tab, line feed, return). */
const INVALID_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;

function xmlText(value: string): string {
  return value
    .replace(INVALID_XML, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** `A`, `B`, …, `Z`, `AA`, … for a zero-based column index. */
export function columnName(index: number): string {
  let name = "";
  for (let rest = index + 1; rest > 0; rest = Math.floor((rest - 1) / 26))
    name = String.fromCharCode(65 + ((rest - 1) % 26)) + name;
  return name;
}

/** Cell styles (styles.xml `cellXfs`): plain, quote-prefixed text, bold header. */
const STYLE = { plain: 0, quoted: 1, header: 2 } as const;

/**
 * One worksheet row of inline-string cells. A formula-like value keeps its text and
 * gets Excel's quote-prefix style, so it shows as typed and is never evaluated (the
 * file has no formula elements at all).
 */
export function xlsxRow(rowNumber: number, cells: readonly string[], header = false): string {
  const xml = cells
    .map((value, index) => {
      const style = header ? STYLE.header : looksLikeFormula(value) ? STYLE.quoted : STYLE.plain;
      const reference = `${columnName(index)}${rowNumber}`;
      return `<c r="${reference}" t="inlineStr"${style ? ` s="${style}"` : ""}><is><t xml:space="preserve">${xmlText(value)}</t></is></c>`;
    })
    .join("");
  return `<row r="${rowNumber}">${xml}</row>`;
}

/** A worksheet name Excel accepts: at most 31 characters, none of `[]:*?/\`. */
function sheetName(name: string): string {
  return name.replace(/[[\]:*?/\\]/g, " ").slice(0, 31) || "Sheet1";
}

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

function staticParts(name: string): [string, string][] {
  return [
    [
      "[Content_Types].xml",
      `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    ],
    [
      "_rels/.rels",
      `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ],
    [
      "xl/workbook.xml",
      `${XML_HEAD}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xmlText(sheetName(name))}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ],
    [
      "xl/_rels/workbook.xml.rels",
      `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ],
    [
      "xl/styles.xml",
      `${XML_HEAD}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" quotePrefix="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    ],
  ];
}

export type SheetOptions = {
  /** The worksheet's tab name. */
  name: string;
  header: readonly string[];
  /** Right-to-left sheet (Arabic). */
  rightToLeft: boolean;
};

/**
 * A streamed spreadsheet: rows are pulled page by page from `pages`, compressed as they
 * come, and never held whole in memory. `pages` is read only when the reader asks for
 * more bytes (back-pressure), and released if the download is cancelled.
 */
export function xlsxStream(
  options: SheetOptions,
  pages: AsyncIterable<readonly (readonly string[])[]>,
): ReadableStream<Uint8Array> {
  const iterator = pages[Symbol.asyncIterator]();
  let sheet: ZipDeflate;
  let zip: Zip;
  let rowNumber = 1;
  let produced = 0;
  let finished = false;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      zip = new Zip((error, chunk, final) => {
        if (error) return controller.error(error);
        if (chunk.length) {
          produced += 1;
          controller.enqueue(chunk);
        }
        if (final) {
          finished = true;
          controller.close();
        }
      });
      for (const [path, xml] of staticParts(options.name)) {
        const part = new ZipDeflate(path, { level: 6 });
        zip.add(part);
        part.push(strToU8(xml), true);
      }
      sheet = new ZipDeflate("xl/worksheets/sheet1.xml", { level: 6 });
      zip.add(sheet);
      const view = options.rightToLeft ? ' rightToLeft="1"' : "";
      sheet.push(
        strToU8(
          `${XML_HEAD}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"${view}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetData>${xlsxRow(rowNumber, options.header, true)}`,
        ),
      );
    },
    // Compression may hold small pages back; a pull ends only once bytes came out (or
    // the file did), or the stream would wait for a pull that never comes.
    async pull() {
      const before = produced;
      while (produced === before && !finished) {
        const next = await iterator.next();
        if (next.done) {
          sheet.push(strToU8("</sheetData></worksheet>"), true);
          zip.end();
          return;
        }
        const xml = next.value.map((cells) => xlsxRow(++rowNumber, cells)).join("");
        if (xml) sheet.push(strToU8(xml));
      }
    },
    async cancel() {
      zip.terminate();
      await iterator.return?.();
    },
  });
}

/** A streamed CSV file (UTF-8 with BOM, comma separated, CRLF), pulled page by page. */
export function csvStream(
  header: readonly string[],
  pages: AsyncIterable<readonly (readonly string[])[]>,
): ReadableStream<Uint8Array> {
  const iterator = pages[Symbol.asyncIterator]();
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(CSV_BOM + csvLine(header)));
    },
    async pull(controller) {
      for (;;) {
        const next = await iterator.next();
        if (next.done) return controller.close();
        const text = next.value.map(csvLine).join("");
        if (text) return controller.enqueue(encoder.encode(text));
      }
    },
    async cancel() {
      await iterator.return?.();
    },
  });
}
