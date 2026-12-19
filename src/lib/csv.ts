const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;
const LEADING_CONTROL_OR_SPACE_RE = /^[\s\u0000-\u001f]+/;
const NEEDS_QUOTING_RE = /[",\r\n]/;

export type CsvCellValue = string | number | boolean | Date | null | undefined;

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) and serializes a single
 * cell according to RFC 4180.
 */
export function serializeCsvCell(value: CsvCellValue): string {
  if (value === null || value === undefined) {
    return "";
  }

  let str = value instanceof Date ? value.toISOString() : String(value);

  const stripped = str.replace(LEADING_CONTROL_OR_SPACE_RE, "");
  if (FORMULA_PREFIX_RE.test(str) || FORMULA_PREFIX_RE.test(stripped)) {
    str = `'${str}`;
  }

  if (NEEDS_QUOTING_RE.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

/**
 * Serializes a header row and data rows into an RFC 4180 CSV document
 * with CSV formula-injection neutralization applied to every cell.
 */
export function toCsv(
  headers: readonly string[],
  rows: readonly (readonly CsvCellValue[])[]
): string {
  const lines: string[] = [headers.map((header) => serializeCsvCell(header)).join(",")];

  for (const row of rows) {
    lines.push(row.map((cell) => serializeCsvCell(cell)).join(","));
  }

  return `${lines.join("\r\n")}\r\n`;
}
