/**
 * Guardrails from PRD section 2 and F9. These scan the source tree so a
 * violation fails CI no matter which milestone introduced it.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..");
const SCANNED_DIRS = ["src", "e2e", "supabase", "scripts", "services", "config"];
const SCANNED_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|mts|py|sql|json|jsonc|css|html|md)$/;
const SELF = relative(ROOT, __filename);

function sourceFiles(dir: string): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return []; // directory not created yet
  }
  return entries.flatMap((name) => {
    if (name === "node_modules" || name.startsWith(".")) return [];
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return SCANNED_EXT.test(name) ? [full] : [];
  });
}

const files = SCANNED_DIRS.flatMap((d) => sourceFiles(join(ROOT, d))).filter(
  (f) => relative(ROOT, f) !== SELF,
);

function offenders(pattern: RegExp): string[] {
  return files.filter((f) => pattern.test(readFileSync(f, "utf8"))).map((f) => relative(ROOT, f));
}

describe("PRD guardrails", () => {
  it("scans at least the app source", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it("never accesses the microphone (principle 2, F9)", () => {
    expect(
      offenders(
        /getUserMedia|mediaDevices|MediaRecorder|webkitSpeechRecognition|SpeechRecognition/,
      ),
    ).toEqual([]);
  });

  it('never calls the tool a "game" (section 1)', () => {
    expect(offenders(/\bgam(e|es|ing|ified|ification)\b/i)).toEqual([]);
  });
});
