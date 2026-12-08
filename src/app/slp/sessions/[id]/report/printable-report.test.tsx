import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { longDateInManila, PrintableReport } from "./printable-report";

describe("PrintableReport (F7 export)", () => {
  it("shows the SLP's final text and who approved it, when", () => {
    render(
      <PrintableReport
        finalText={"Session report\nTarget sound: /ɡ/\n\nThe child practised well."}
        approvedAt="2026-12-07T17:30:00.000Z"
        slp={{ fullName: "Ana Reyes", licenseNo: "0012345" }}
      />,
    );
    const doc = screen.getByTestId("printable-report");
    expect(doc).toHaveTextContent("Target sound: /ɡ/");
    expect(doc).toHaveTextContent("The child practised well.");
    expect(doc).toHaveTextContent(
      "Approved by Ana Reyes, PRC license no. 0012345, on December 8, 2026.",
    );
    expect(doc).toHaveTextContent(/drafted with AI assistance/);
  });

  it("dates the approval in Philippine time", () => {
    // 23:30 UTC on 7 December is 8 December in Manila.
    expect(longDateInManila("2026-12-07T23:30:00.000Z")).toBe("December 8, 2026");
  });
});
