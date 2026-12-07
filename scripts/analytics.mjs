// Runs the analytics service (services/analytics) with its own virtual environment.
//   node scripts/analytics.mjs test   -> pytest
//   node scripts/analytics.mjs dev    -> uvicorn on port 8000
// Set the environment up once: see services/analytics/README.md.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const dir = join(import.meta.dirname, "..", "services", "analytics");
const python = join(
  dir,
  ".venv",
  process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
);
if (!existsSync(python)) {
  console.error(
    "services/analytics/.venv is missing. Create it first:\n" +
      "  cd services/analytics\n  python -m venv .venv\n" +
      "  .venv/Scripts/python -m pip install -r requirements-dev.txt   (macOS/Linux: .venv/bin/python)",
  );
  process.exit(1);
}
const args = {
  test: ["-m", "pytest", "-q"],
  dev: ["-m", "uvicorn", "app.main:app", "--port", "8000", "--reload"],
}[process.argv[2]];
if (!args) {
  console.error("Usage: node scripts/analytics.mjs test|dev");
  process.exit(1);
}
const r = spawnSync(python, args, { cwd: dir, stdio: "inherit" });
process.exit(r.status ?? 1);
