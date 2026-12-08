"use client";

import { buttonClass } from "@/components/styles";

/** Opens the browser's print dialog, where "Save as PDF" makes the file. */
export function PrintButton() {
  return (
    <button type="button" className={buttonClass("primary")} onClick={() => window.print()}>
      Print or save as PDF
    </button>
  );
}
