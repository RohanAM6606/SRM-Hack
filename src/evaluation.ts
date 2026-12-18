import fs from "node:fs/promises";
import path from "node:path";

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .sort(([a],[b]) => a.localeCompare(b)).map(([k,v]) => [k, stable(v)]));
  }
  return value;
}
export function canonical(value: unknown): string {
  return JSON.stringify(stable(value));
}
export async function evaluateLevel3Json(uploadedFile: string | Buffer) {
  const expectedPath = path.resolve(process.cwd(), "data/private/level3-expected.json");
  const raw = Buffer.isBuffer(uploadedFile) ? uploadedFile.toString("utf8") : await fs.readFile(uploadedFile, "utf8");
  let submitted: unknown;
  try { submitted = JSON.parse(raw); }
  catch {
    return { passed: false, score: 0, method: "deterministic-json" as const,
      summary: "The file is not valid JSON.", checks: [{ name: "JSON syntax", passed: false, detail: "Could not parse the uploaded file." }] };
  }
  const expected = JSON.parse(await fs.readFile(expectedPath, "utf8")) as unknown;
  const isObject = !!submitted && typeof submitted === "object" && !Array.isArray(submitted);
  const hasResults = isObject && Array.isArray((submitted as any).results);
  const hasMeta = isObject && !!(submitted as any).meta && typeof (submitted as any).meta === "object";
  const exact = canonical(submitted) === canonical(expected);
  const checks = [
    { name: "JSON syntax", passed: true, detail: "Valid JSON document." },
    { name: "Top-level response shape", passed: isObject && hasResults && hasMeta, detail: "Expected an object with results[] and meta{}." },
    { name: "Ground-truth comparison", passed: exact, detail: exact ? "Submitted output matches the expected result." : "One or more values, records, fields, or ordering rules differ from the expected result." }
  ];
  return {
    passed: exact,
    score: exact ? 100 : 0,
    method: "deterministic-json" as const,
    summary: exact ? "All deterministic checks passed." : "Submission parsed, but did not match the expected result. Review the schema and data rules.",
    checks
  };
}
