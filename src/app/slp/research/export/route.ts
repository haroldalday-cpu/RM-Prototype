import { getCurrentSlp } from "@/lib/auth/dal";
import { dateInManila } from "@/lib/report/template";
import { buildResearchExport } from "@/lib/research/dataset";
import { loadResearchSource } from "@/lib/research/load";
import { createZip } from "@/lib/research/zip";

/**
 * Anonymised research export (F9): one ZIP of CSV files, so every file shares
 * the same random IDs. Covers only the signed-in SLP's own children (RLS).
 */
export async function GET() {
  await getCurrentSlp();
  const now = new Date();
  const { files } = buildResearchExport(await loadResearchSource(), { exportedAt: now });
  const zip = createZip(files, now);
  return new Response(zip as Uint8Array<ArrayBuffer>, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="research-export-${dateInManila(now.toISOString())}.zip"`,
      "Cache-Control": "no-store",
    },
  });
}
