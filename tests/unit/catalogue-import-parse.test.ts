/**
 * T-43 (spec 012b AC-41; TASK-319): the bulk upload's parser fixtures. Accepted: a `;`-delimited
 * CSV with a BOM and `229,00`, a `,`-delimited CSV, an XLSX whose `instructions` and `lists`
 * sheets are ignored. Refused with no row: `.xls`, `.xlsm`, `.ods`, each format renamed as the
 * other, a VBA part, 2 MB plus one byte, 1,001 rows, 201 SKUs, a zip bomb past 20 MB inflated, a
 * lying-header zip whose headers declare 1 KB per part, 101 entries, a DTD and an external entity,
 * Windows-1250 bytes, an unknown, a duplicated and a missing required column. Row errors: a
 * formula cell with a cached value, a number-typed price, one text cell per leading character.
 * Fixtures are built in memory with fflate; nothing is read from or written to disk.
 */
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";

import { CATALOGUE_IMPORT_LIMITS } from "../../src/config/catalogue-import";
import {
  IMPORT_COLUMN_IDS,
  buildImportFile,
  declaredFormat,
  parseImportFile,
} from "../../src/modules/catalog/import";
import { XmlRefused, parseXml } from "../../src/modules/catalog/import/xml";

const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

function csv(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function cell(ref: string, inner: string, attrs = ""): string {
  return `<c r="${ref}"${attrs}>${inner}</c>`;
}

function inline(ref: string, text: string): string {
  return cell(ref, `<is><t>${text}</t></is>`, ' t="inlineStr"');
}

/** A minimal workbook whose `products` sheet is `rowsXml`. */
function xlsx(
  rowsXml: string,
  extra: Record<string, Uint8Array> = {},
  options: {
    readonly sheetPrefix?: string;
    readonly contentType?: string;
  } = {},
): Uint8Array {
  return zipSync({
    "[Content_Types].xml": strToU8(
      `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/xl/workbook.xml" ContentType="${options.contentType ?? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"}"/></Types>`,
    ),
    "xl/workbook.xml": strToU8(
      `<?xml version="1.0"?><workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="instructions" sheetId="2" r:id="rId2"/><sheet name="products" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>`,
    ),
    "xl/worksheets/sheet1.xml": strToU8(
      `${options.sheetPrefix ?? '<?xml version="1.0"?>'}<worksheet xmlns="${MAIN}"><sheetData>${rowsXml}</sheetData></worksheet>`,
    ),
    "xl/worksheets/sheet2.xml": strToU8(
      `<?xml version="1.0"?><worksheet xmlns="${MAIN}"><sheetData><row r="1">${inline("A1", "=ignored")}</row></sheetData></worksheet>`,
    ),
    ...extra,
  });
}

const HEADER_XML = `<row r="1">${inline("A1", "sku")}${inline("B1", "florist")}${inline("C1", "size")}${inline("D1", "price")}${inline("E1", "name_en")}</row>`;

function refusal(result: ReturnType<typeof parseImportFile>): string {
  return result.ok ? "accepted" : result.refusal.code;
}

describe("accepted files (T-43)", () => {
  it("a ;-delimited CSV with a BOM keeps 229,00 as typed text", () => {
    const result = parseImportFile(
      csv(
        "﻿sku;florist;size;price\r\nFO-BQ-047;pl-krk-pod-lipa;stems_15;229,00\r\n",
      ),
      "csv",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.parsed.rows).toEqual([
      {
        line: 2,
        cells: {
          sku: "FO-BQ-047",
          florist: "pl-krk-pod-lipa",
          size: "stems_15",
          price: "229,00",
        },
        issues: [],
      },
    ]);
    expect(result.parsed.format).toBe("csv");
  });

  it("a ,-delimited CSV with RFC 4180 quoting, header ids case-insensitive", () => {
    const result = parseImportFile(
      csv(
        'SKU,Florist,Size,name_en\nFO-BQ-047,pl-krk-pod-lipa,stems_15,"Róże, ""białe"""\n',
      ),
      "csv",
    );
    expect(result.ok && result.parsed.rows[0]?.cells["name_en"]).toBe(
      'Róże, "białe"',
    );
  });

  it("keeps right-to-left and special characters exactly", () => {
    const result = parseImportFile(
      csv(
        "sku,florist,size,name_en\nFO-BQ-047,pl-krk-pod-lipa,stems_15,ورود حمراء & <b>\n",
      ),
      "csv",
    );
    expect(result.ok && result.parsed.rows[0]?.cells["name_en"]).toBe(
      "ورود حمراء & <b>",
    );
  });

  it("an XLSX reads only its products sheet (instructions and lists ignored)", () => {
    const result = parseImportFile(
      xlsx(
        `${HEADER_XML}<row r="2">${inline("A2", "FO-BQ-047")}${inline("B2", "pl-krk-pod-lipa")}${inline("C2", "stems_15")}${inline("D2", "229,00")}</row>`,
      ),
      "xlsx",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.parsed.format).toBe("xlsx");
    expect(result.parsed.rows).toEqual([
      {
        line: 2,
        cells: {
          sku: "FO-BQ-047",
          florist: "pl-krk-pod-lipa",
          size: "stems_15",
          price: "229,00",
        },
        issues: [],
      },
    ]);
  });

  it("the template it writes reads back with every column and no row", () => {
    for (const format of ["csv", "xlsx"] as const) {
      const bytes = buildImportFile({
        format,
        rows: [],
        instructions: [["sku", "x"]],
      });
      expect(refusal(parseImportFile(bytes, format))).toBe("empty");
    }
    const filled = buildImportFile({
      format: "xlsx",
      rows: [
        {
          sku: "FO-BQ-047",
          florist: "pl-krk-pod-lipa",
          size: "stems_15",
          price: "229,00",
        },
      ],
      instructions: [],
    });
    const result = parseImportFile(filled, "xlsx");
    expect(result.ok && result.parsed.rows[0]?.cells).toEqual({
      sku: "FO-BQ-047",
      florist: "pl-krk-pod-lipa",
      size: "stems_15",
      price: "229,00",
    });
  });
});

describe("refused files store no row (T-43)", () => {
  const goodCsv = csv("sku,florist,size\nFO-BQ-047,pl-krk-pod-lipa,stems_15\n");
  const goodXlsx = xlsx(
    `${HEADER_XML}<row r="2">${inline("A2", "FO-BQ-047")}${inline("B2", "a-b")}${inline("C2", "stems_15")}</row>`,
  );

  it("names: .xls, .xlsm, .ods and an unknown extension", () => {
    expect(refusal(parseImportFile(goodXlsx, declaredFormat("list.xls")))).toBe(
      "format_xls",
    );
    expect(
      refusal(parseImportFile(goodXlsx, declaredFormat("list.XLSM"))),
    ).toBe("format_macro");
    expect(refusal(parseImportFile(goodXlsx, declaredFormat("list.ods")))).toBe(
      "format_ods",
    );
    expect(refusal(parseImportFile(goodCsv, declaredFormat("list.txt")))).toBe(
      "format_unknown",
    );
  });

  it("signatures: an OLE2 .xls body, an .xlsx renamed .csv, a CSV renamed .xlsx", () => {
    const ole2 = new Uint8Array([
      0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0,
    ]);
    expect(refusal(parseImportFile(ole2, "xlsx"))).toBe("format_xls");
    expect(refusal(parseImportFile(goodXlsx, "csv"))).toBe("format_mismatch");
    expect(refusal(parseImportFile(goodCsv, "xlsx"))).toBe("format_mismatch");
  });

  it("an .ods body and a VBA part, whatever the name", () => {
    const ods = zipSync({
      mimetype: strToU8("application/vnd.oasis.opendocument.spreadsheet"),
    });
    expect(refusal(parseImportFile(ods, "xlsx"))).toBe("format_ods");
    const vba = xlsx(HEADER_XML, {
      "xl/vbaProject.bin": new Uint8Array([1, 2, 3]),
    });
    expect(refusal(parseImportFile(vba, "xlsx"))).toBe("format_macro");
    const macroType = xlsx(
      HEADER_XML,
      {},
      { contentType: "application/vnd.ms-excel.sheet.macroEnabled.main+xml" },
    );
    expect(refusal(parseImportFile(macroType, "xlsx"))).toBe("format_macro");
  });

  it("2 MB plus one byte, while 2 MB itself is read", () => {
    const limit = CATALOGUE_IMPORT_LIMITS.maxBytes;
    const head = "sku,florist,size\nFO-BQ-047,pl-krk-pod-lipa,stems_15\n";
    const padded = (size: number): Uint8Array =>
      csv(head + " ".repeat(size - head.length));
    expect(refusal(parseImportFile(padded(limit + 1), "csv"))).toBe(
      "too_large",
    );
    expect(refusal(parseImportFile(padded(limit), "csv"))).toBe("accepted");
  });

  it("1,001 data rows, 201 SKUs; 1,000 and 200 pass", () => {
    const rows = (count: number, skus: number): Uint8Array =>
      csv(
        `sku,florist,size\n${Array.from({ length: count }, (_, i) => `FO-BQ-${String(i % skus).padStart(3, "0")},a-b,stems_${String(i)}`).join("\n")}\n`,
      );
    const many = parseImportFile(rows(1_001, 100), "csv");
    expect(many.ok ? "accepted" : many.refusal).toEqual({
      code: "too_many_rows",
      count: 1_001,
    });
    expect(refusal(parseImportFile(rows(1_000, 100), "csv"))).toBe("accepted");
    const tenThousand = parseImportFile(rows(10_001, 100), "csv");
    expect(tenThousand.ok ? "accepted" : tenThousand.refusal.code).toBe(
      "too_many_rows",
    );
    const skuRows = (skus: number): Uint8Array =>
      csv(
        `sku,florist,size\n${Array.from({ length: skus }, (_, i) => `FO-BQ-${String(i).padStart(3, "0")},a-b,stems_9`).join("\n")}\n`,
      );
    const wide = parseImportFile(skuRows(201), "csv");
    expect(wide.ok ? "accepted" : wide.refusal).toEqual({
      code: "too_many_skus",
      count: 201,
    });
    expect(refusal(parseImportFile(skuRows(200), "csv"))).toBe("accepted");
  });

  it("a zip bomb past 20 MB inflated is refused once the limit is inflated", () => {
    const bomb = xlsx(HEADER_XML, {
      "xl/media/big.bin": new Uint8Array(21 * 1024 * 1024),
    });
    expect(bomb.byteLength).toBeLessThan(CATALOGUE_IMPORT_LIMITS.maxBytes);
    expect(refusal(parseImportFile(bomb, "xlsx"))).toBe("unsafe");
    const under = xlsx(HEADER_XML, {
      "xl/media/big.bin": new Uint8Array(19 * 1024 * 1024),
    });
    expect(refusal(parseImportFile(under, "xlsx"))).toBe("empty");
  });

  it("a lying header declaring 1 KB per part is refused by bytes actually inflated", () => {
    const bomb = xlsx(HEADER_XML, {
      "xl/media/big.bin": new Uint8Array(21 * 1024 * 1024),
    });
    const lying = new Uint8Array(bomb);
    const view = new DataView(lying.buffer);
    // Every local header (PK\x03\x04) and central record (PK\x01\x02) claims 1 KB uncompressed.
    for (let i = 0; i + 30 < lying.length; i += 1) {
      const signature = view.getUint32(i, true);
      if (signature === 0x04034b50) view.setUint32(i + 22, 1024, true);
      if (signature === 0x02014b50) view.setUint32(i + 24, 1024, true);
    }
    expect(refusal(parseImportFile(lying, "xlsx"))).toBe("unsafe");
  });

  it("101 entries; 100 pass", () => {
    const entries = (count: number): Record<string, Uint8Array> =>
      Object.fromEntries(
        Array.from({ length: count }, (_, i) => [
          `xl/media/${String(i)}.bin`,
          new Uint8Array(1),
        ]),
      );
    expect(
      refusal(parseImportFile(xlsx(HEADER_XML, entries(101 - 5)), "xlsx")),
    ).toBe("unsafe");
    expect(
      refusal(parseImportFile(xlsx(HEADER_XML, entries(100 - 5)), "xlsx")),
    ).toBe("empty");
  });

  it("a DTD and an external entity in sheet1.xml, with no file or network read", () => {
    const dtd = xlsx(
      HEADER_XML,
      {},
      {
        sheetPrefix:
          '<?xml version="1.0"?><!DOCTYPE worksheet [<!ELEMENT worksheet ANY>]>',
      },
    );
    expect(refusal(parseImportFile(dtd, "xlsx"))).toBe("unsafe");
    const external = xlsx(
      `<row r="1">${inline("A1", "&xxe;")}</row>`,
      {},
      {
        sheetPrefix:
          '<?xml version="1.0"?><!DOCTYPE w [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>',
      },
    );
    expect(refusal(parseImportFile(external, "xlsx"))).toBe("unsafe");
    // A DTD in a part the reader never opens refuses the file too.
    const hidden = xlsx(HEADER_XML, {
      "xl/externalLinks/externalLink1.xml": strToU8(
        '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e SYSTEM "http://example.test/">]><x/>',
      ),
    });
    expect(refusal(parseImportFile(hidden, "xlsx"))).toBe("unsafe");
    const undeclared = xlsx(`<row r="1">${inline("A1", "&xxe;")}</row>`);
    expect(refusal(parseImportFile(undeclared, "xlsx"))).toBe("unsafe");
  });

  it("Windows-1250 bytes are not UTF-8", () => {
    // "róża" in Windows-1250: ó = 0xF3, ż = 0xBF.
    const bytes = new Uint8Array([
      ...csv("sku,florist,size,name_en\nFO-BQ-047,a-b,stems_9,r"),
      0xf3,
      0xbf,
      0x61,
      0x0a,
    ]);
    expect(refusal(parseImportFile(bytes, "csv"))).toBe("not_utf8");
  });

  it("an unknown, a duplicated and a missing required column; a column's text never echoed", () => {
    const unknown = parseImportFile(
      csv("sku,florist,size,notes\nFO-BQ-047,a-b,stems_9,call Ewa\n"),
      "csv",
    );
    expect(unknown.ok ? "accepted" : unknown.refusal).toEqual({
      code: "column_unknown",
      count: 4,
    });
    const duplicate = parseImportFile(
      csv("sku,florist,size,price,PRICE\nFO-BQ-047,a-b,stems_9,1,2\n"),
      "csv",
    );
    expect(duplicate.ok ? "accepted" : duplicate.refusal).toEqual({
      code: "column_duplicate",
      column: "price",
    });
    const missing = parseImportFile(csv("florist,size\na-b,stems_9\n"), "csv");
    expect(missing.ok ? "accepted" : missing.refusal).toEqual({
      code: "column_missing",
      column: "sku",
    });
  });

  it("an empty sheet and a header-only file", () => {
    expect(refusal(parseImportFile(csv(""), "csv"))).toBe("empty");
    expect(refusal(parseImportFile(csv("sku,florist,size\n"), "csv"))).toBe(
      "empty",
    );
    expect(refusal(parseImportFile(xlsx(""), "xlsx"))).toBe("empty");
  });

  it("random bytes named .xlsx are refused, never thrown", () => {
    const fake = new Uint8Array([
      0x50, 0x4b, 0x03, 0x04, 9, 9, 9, 9, 9, 9, 9, 9,
    ]);
    expect(refusal(parseImportFile(fake, "xlsx"))).toBe("unreadable");
  });
});

describe("row errors name their column (T-43)", () => {
  it("a formula cell with a cached value, and a number-typed price cell", () => {
    const result = parseImportFile(
      xlsx(
        `${HEADER_XML}<row r="2">${inline("A2", "FO-BQ-047")}${inline("B2", "a-b")}${inline("C2", "stems_15")}${cell("D2", "<f>SUM(1,2)</f><v>3</v>")}${cell("E2", '<f>WEBSERVICE("http://x")</f><v>x</v>', ' t="str"')}</row><row r="3">${inline("A3", "FO-BQ-047")}${inline("B3", "a-b")}${inline("C3", "stems_9")}${cell("D3", "<v>229</v>", ' t="n"')}</row>`,
      ),
      "xlsx",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.parsed.rows.map((row) => row.issues)).toEqual([
      [
        { column: "price", rule: "import.formula_cell" },
        { column: "name_en", rule: "import.formula_cell" },
      ],
      [{ column: "price", rule: "price.number_cell" }],
    ]);
    expect(result.parsed.rows[0]?.cells["price"]).toBeUndefined();
  });

  it.each([
    ["=1+1", "copy.formula_lead"],
    ["+48 600", "copy.formula_lead"],
    ["-5", "copy.formula_lead"],
    ["@SUM(A1)", "copy.formula_lead"],
    ["'quoted", "copy.formula_lead"],
    ["\tTabbed", "copy.formula_lead"],
    ["\rReturn", "copy.formula_lead"],
    ["  =after spaces", "copy.formula_lead"],
  ])("a text cell starting %j is %s", (text, rule) => {
    const result = parseImportFile(
      xlsx(
        `${HEADER_XML}<row r="2">${inline("A2", "FO-BQ-047")}${inline("B2", "a-b")}${inline("C2", "stems_15")}${inline("E2", text.replace("\r", "_x000D_"))}</row>`,
      ),
      "xlsx",
    );
    expect(result.ok && result.parsed.rows[0]?.issues).toEqual([
      { column: "name_en", rule },
    ]);
  });

  it("a cell over 2,000 characters; 2,000 pass", () => {
    const row = (name: string): Uint8Array =>
      csv(`sku,florist,size,name_en\nFO-BQ-047,a-b,stems_9,${name}\n`);
    const long = parseImportFile(row("x".repeat(2_001)), "csv");
    expect(long.ok && long.parsed.rows[0]?.issues).toEqual([
      { column: "name_en", rule: "import.cell_too_long" },
    ]);
    const fits = parseImportFile(row("x".repeat(2_000)), "csv");
    expect(fits.ok && fits.parsed.rows[0]?.issues).toEqual([]);
  });

  it("values outside a column's schema are cell format errors", () => {
    const result = parseImportFile(
      csv(
        "sku,florist,size,vase,freshness_days,country,currency\nFO-XX-1,a-b,stems_9,maybe,61,pol,pln\n",
      ),
      "csv",
    );
    expect(
      result.ok && result.parsed.rows[0]?.issues.map((issue) => issue.column),
    ).toEqual(["sku", "vase", "freshness_days", "country"]);
    expect(result.ok && result.parsed.rows[0]?.cells["currency"]).toBe("PLN");
  });

  it("the payload keys are column ids only", () => {
    const result = parseImportFile(
      csv("sku,florist,size\nFO-BQ-047,a-b,stems_9\n"),
      "csv",
    );
    const keys = result.ok
      ? Object.keys(result.parsed.rows[0]?.cells ?? {})
      : [];
    expect(keys.every((key) => IMPORT_COLUMN_IDS.includes(key))).toBe(true);
  });
});

describe("the XML reader itself refuses declarations (defence in depth)", () => {
  it("a DTD, an entity declaration and an unknown entity throw unsafe", () => {
    for (const text of [
      '<!DOCTYPE a [<!ENTITY x "y">]><a/>',
      '<a><!ENTITY x "y"></a>',
      "<a>&x;</a>",
    ]) {
      expect(() => parseXml(text)).toThrow(XmlRefused);
    }
    expect(parseXml("<a>&lt;&#65;&#x42;</a>").children).toEqual(["<AB"]);
  });
});
