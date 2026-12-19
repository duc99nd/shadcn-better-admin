import { describe, expect, it } from "vitest";
import { serializeCsvCell, toCsv } from "@/lib/csv";

describe("CSV formula-injection protection and RFC 4180 serialization", () => {
  it("neutralizes cells starting with spreadsheet formula triggers", () => {
    expect(serializeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(serializeCsvCell("+1+1")).toBe("'+1+1");
    expect(serializeCsvCell("-2+3")).toBe("'-2+3");
    expect(serializeCsvCell("@SUM(A1:A10)")).toBe("'@SUM(A1:A10)");
    expect(serializeCsvCell("\t=1+1")).toBe("'\t=1+1");
    expect(serializeCsvCell("\r=1+1")).toBe(`"'\r=1+1"`);
  });

  it("neutralizes formula triggers hidden behind leading spaces or control chars", () => {
    expect(serializeCsvCell('   =HYPERLINK("https://evil.example")')).toBe(
      `"'   =HYPERLINK(""https://evil.example"")"`
    );
    expect(serializeCsvCell("\u0000+1+1")).toBe("'\u0000+1+1");
    expect(serializeCsvCell(" \t @SUM(1,2)")).toBe(`"' \t @SUM(1,2)"`);
  });

  it("preserves safe text and applies RFC 4180 quoting for commas, quotes, and newlines", () => {
    expect(serializeCsvCell("Alex Rivera")).toBe("Alex Rivera");
    expect(serializeCsvCell("admin@shadcn-better-admin.dev")).toBe("admin@shadcn-better-admin.dev");
    expect(serializeCsvCell(null)).toBe("");
    expect(serializeCsvCell(undefined)).toBe("");
    expect(serializeCsvCell("Last, First")).toBe(`"Last, First"`);
    expect(serializeCsvCell('Quoted "value"')).toBe(`"Quoted ""value"""`);
    expect(serializeCsvCell("Line 1\nLine 2")).toBe(`"Line 1\nLine 2"`);
  });

  it("serializes complete CSV documents with CRLF line endings", () => {
    const output = toCsv(
      ["Name", "Note"],
      [
        ["Maya Chen", "Normal note"],
        ["Attacker", "=1+1,danger"],
      ]
    );

    expect(output).toBe(`Name,Note\r\nMaya Chen,Normal note\r\nAttacker,"'=1+1,danger"\r\n`);
  });
});
