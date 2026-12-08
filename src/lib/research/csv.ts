/**
 * CSV writing (RFC 4180) for the research export. Text cells that a
 * spreadsheet would run as a formula are prefixed with an apostrophe;
 * numbers are written as they are, so negative values stay numbers.
 */

export type Cell = string | number | boolean | null | undefined;

const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: Cell): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  const text = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** A CSV file with a header row, CRLF line ends and a UTF-8 byte order mark (for Excel and IPA symbols). */
export function toCsv<C extends string>(columns: readonly C[], rows: Record<C, Cell>[]): string {
  const lines = [
    columns.join(","),
    ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(",")),
  ];
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
