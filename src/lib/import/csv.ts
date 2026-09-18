/**
 * A small RFC 4180 CSV reader.
 *
 * Hand-written rather than pulled in as a dependency because the requirements are narrow and
 * well defined, but it does handle the three things a naive `split(",")` gets wrong and which
 * this data actually contains: quoted fields, commas inside quotes, and newlines inside quotes.
 * Escaped quotes are the doubled form (`""`) that Notion and Excel both emit.
 */

export interface CsvTable {
  headers: string[];
  /** One record per row, keyed by header. Short rows are padded with empty strings. */
  rows: Record<string, string>[];
}

/** Split CSV text into a matrix of raw cells. */
export function parseCsvMatrix(input: string): string[][] {
  // Strip a UTF-8 BOM, which Notion writes and which would otherwise corrupt the first header.
  const text = input.replace(/^﻿/, "");

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let index = 0;

  const endField = () => {
    row.push(field);
    field = "";
  };

  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };

  while (index < text.length) {
    const char = text[index];

    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 2;
          continue;
        }
        inQuotes = false;
        index += 1;
        continue;
      }
      field += char;
      index += 1;
      continue;
    }

    if (char === '"') {
      inQuotes = true;
      index += 1;
      continue;
    }

    if (char === ",") {
      endField();
      index += 1;
      continue;
    }

    if (char === "\r") {
      // Treat CRLF and a lone CR as one terminator.
      endRow();
      index += text[index + 1] === "\n" ? 2 : 1;
      continue;
    }

    if (char === "\n") {
      endRow();
      index += 1;
      continue;
    }

    field += char;
    index += 1;
  }

  // A trailing newline leaves nothing pending; anything else is a final unterminated row.
  if (field.length > 0 || row.length > 0) endRow();

  return rows;
}

export function parseCsv(input: string): CsvTable {
  const matrix = parseCsvMatrix(input);

  if (matrix.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = matrix[0].map((header) => header.trim());

  const rows = matrix.slice(1).reduce<Record<string, string>[]>((accumulator, cells) => {
    // A blank trailing line is not a record.
    if (cells.length === 1 && cells[0].trim() === "") return accumulator;

    const record: Record<string, string> = {};
    headers.forEach((header, columnIndex) => {
      record[header] = cells[columnIndex] ?? "";
    });
    accumulator.push(record);
    return accumulator;
  }, []);

  return { headers, rows };
}
