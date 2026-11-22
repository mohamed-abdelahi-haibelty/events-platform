import { strFromU8, unzipSync } from "fflate";
import { describe, expect, test } from "vitest";

import {
  columnName,
  CSV_BOM,
  csvField,
  csvLine,
  csvStream,
  looksLikeFormula,
  xlsxRow,
  xlsxStream,
  xlsxWorkbook,
} from "./spreadsheet";

async function* pagesOf(...pages: string[][][]) {
  for (const page of pages) yield page;
}

async function bytes(stream: ReadableStream<Uint8Array>) {
  const chunks: Uint8Array[] = [];
  const reader = stream.getReader();
  for (let read = await reader.read(); !read.done; read = await reader.read())
    chunks.push(read.value);
  const out = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

describe("formula injection", () => {
  test.each(["=1+1", "+22212345678", "-2", "@SUM(A1)", "\t=cmd", "\r=cmd"])(
    "%j reads as a formula",
    (value) => expect(looksLikeFormula(value)).toBe(true),
  );
  test.each(["Aïcha", "عائشة", "1+1", " =x", ""])("%j does not", (value) =>
    expect(looksLikeFormula(value)).toBe(false),
  );

  test("a CSV cell that could run is prefixed with an apostrophe", () => {
    expect(csvField('=HYPERLINK("http://x","y")')).toBe(`"'=HYPERLINK(""http://x"",""y"")"`);
    expect(csvField("@cmd")).toBe("'@cmd");
    expect(csvField("+22236000000")).toBe("'+22236000000");
    expect(csvField("Mint Ahmed")).toBe("Mint Ahmed");
  });

  test("an xlsx cell keeps its text, is quote-prefixed and never a formula", () => {
    const row = xlsxRow(2, ["=1+1", "عائشة", 'a<b & "c"']);
    expect(row).toContain('<c r="A2" t="inlineStr" s="1"><is><t xml:space="preserve">=1+1</t>');
    expect(row).toContain('<c r="B2" t="inlineStr"><is><t xml:space="preserve">عائشة</t>');
    expect(row).toContain("a&lt;b &amp; &quot;c&quot;");
    expect(row).not.toContain("<f>");
  });
});

test("CSV lines quote separators, quotes and line breaks (RFC 4180)", () => {
  expect(csvLine(["a,b", 'say "hi"', "two\nlines", "plain"])).toBe(
    '"a,b","say ""hi""","two\nlines",plain\r\n',
  );
});

test("column names run A…Z, AA…", () => {
  expect([0, 25, 26, 27, 51, 52, 701, 702].map(columnName)).toEqual([
    "A",
    "Z",
    "AA",
    "AB",
    "AZ",
    "BA",
    "ZZ",
    "AAA",
  ]);
});

test("a CSV stream starts with the BOM and the header, then every page", async () => {
  const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(
    await bytes(csvStream(["Nom", "Ville"], pagesOf([["عائشة", "نواكشوط"]], [], [["=x", "y"]]))),
  );
  expect(text.startsWith(CSV_BOM)).toBe(true);
  expect(text.slice(1)).toBe("Nom,Ville\r\nعائشة,نواكشوط\r\n'=x,y\r\n");
});

test("an xlsx stream is a valid workbook with every row, RTL for Arabic", async () => {
  const file = unzipSync(
    await bytes(
      xlsxStream(
        { name: "Inscrits: [test]", header: ["الاسم", "Ville"], rightToLeft: true },
        pagesOf([["عائشة", "=1+1"]], [], [["Omar", "Nouakchott"]]),
      ),
    ),
  );
  expect(Object.keys(file).sort()).toEqual([
    "[Content_Types].xml",
    "_rels/.rels",
    "xl/_rels/workbook.xml.rels",
    "xl/styles.xml",
    "xl/workbook.xml",
    "xl/worksheets/sheet1.xml",
  ]);
  const sheet = strFromU8(file["xl/worksheets/sheet1.xml"] ?? new Uint8Array());
  expect(sheet).toContain('rightToLeft="1"');
  expect(sheet.match(/<row /g)).toHaveLength(3);
  expect(sheet).toContain('<c r="A1" t="inlineStr" s="2"><is><t xml:space="preserve">الاسم</t>');
  expect(sheet).toContain('<c r="B2" t="inlineStr" s="1"><is><t xml:space="preserve">=1+1</t>');
  expect(sheet).toContain('<row r="3"><c r="A3"');
  expect(sheet).not.toContain("<f>");
  expect(sheet.endsWith("</sheetData></worksheet>")).toBe(true);
  expect(strFromU8(file["xl/workbook.xml"] ?? new Uint8Array())).toContain(
    'name="Inscrits   test "',
  );
});

test("a cancelled stream releases its source", async () => {
  let released = false;
  async function* source() {
    try {
      for (;;) yield [["row"]];
    } finally {
      released = true;
    }
  }
  const reader = csvStream(["h"], source()).getReader();
  await reader.read();
  await reader.read();
  await reader.cancel();
  expect(released).toBe(true);
});

describe("xlsxWorkbook", () => {
  test("writes one worksheet per sheet, with number and percentage cells", () => {
    const files = unzipSync(
      xlsxWorkbook(
        [
          {
            name: "Résumé",
            rows: [{ cells: ["Inscrits", 4] }, { cells: ["Taux", { percent: 0.75 }] }],
          },
          { name: "Détail", rows: [{ cells: ["Question"], header: true }, { cells: ["=x", 2] }] },
        ],
        { rightToLeft: true },
      ),
    );
    const workbook = strFromU8(files["xl/workbook.xml"] ?? new Uint8Array());
    expect(workbook).toContain('<sheet name="Résumé" sheetId="1" r:id="rId1"/>');
    expect(workbook).toContain('<sheet name="Détail" sheetId="2" r:id="rId2"/>');
    expect(strFromU8(files["[Content_Types].xml"] ?? new Uint8Array())).toContain(
      "/xl/worksheets/sheet2.xml",
    );
    const first = strFromU8(files["xl/worksheets/sheet1.xml"] ?? new Uint8Array());
    expect(first).toContain('rightToLeft="1"');
    expect(first).toContain('<c r="B1"><v>4</v></c>');
    expect(first).toContain('<c r="B2" s="3"><v>0.75</v></c>');
    const second = strFromU8(files["xl/worksheets/sheet2.xml"] ?? new Uint8Array());
    expect(second).toContain('<c r="A1" t="inlineStr" s="2">');
    expect(second).toContain('<c r="A2" t="inlineStr" s="1">');
    expect(second).not.toContain("<f>");
  });
});
