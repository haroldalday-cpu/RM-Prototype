import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { FormState } from "@/lib/form-state";
import { ReportPanel, type ReportView } from "./report-panel";

vi.mock("./report-actions", () => ({
  saveReport: vi.fn(),
  generateReportFromForm: vi.fn(),
}));

const DRAFT: ReportView = {
  draft_text: "SESSION REPORT\nDate: 2026-12-07\n\nSummary\nThe child practised /s/.",
  final_text: null,
  status: "draft",
  draft_generated_at: "2026-12-07T02:00:00Z",
  approved_at: null,
  edit_seconds: null,
};

function recorder() {
  const forms: FormData[] = [];
  const action = vi.fn(async (_s: FormState, f: FormData): Promise<FormState> => {
    forms.push(f);
    return { success: "ok" };
  });
  return { action, forms };
}

describe("ReportPanel (F7)", () => {
  it("labels the draft and fills the editor with the generated text", () => {
    render(<ReportPanel sessionId="sess" report={DRAFT} saveAction={recorder().action} />);
    expect(screen.queryByTestId("report-export")).toBeNull();
    expect(screen.getByTestId("draft-label")).toHaveTextContent(
      "AI-generated draft, review before approving",
    );
    expect(screen.getByLabelText("Report text")).toHaveValue(DRAFT.draft_text);
    expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument();
  });

  it("does not approve on Save edits: only the Approve button sends intent=approve", async () => {
    const { action, forms } = recorder();
    render(<ReportPanel sessionId="sess" report={DRAFT} saveAction={action} />);
    fireEvent.change(screen.getByLabelText("Report text"), {
      target: { value: "Edited report." },
    });

    fireEvent.click(screen.getByRole("button", { name: "Save edits" }));
    await waitFor(() => expect(forms).toHaveLength(1));
    expect(forms[0].get("intent")).toBe("save");
    expect(forms[0].get("finalText")).toBe("Edited report.");
    expect(forms[0].get("sessionId")).toBe("sess");
    expect(Number(forms[0].get("editSeconds"))).toBeGreaterThanOrEqual(0);

    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(forms).toHaveLength(2));
    expect(forms[1].get("intent")).toBe("approve");
  });

  it("never submits by itself", async () => {
    const { action } = recorder();
    render(<ReportPanel sessionId="sess" report={DRAFT} saveAction={action} />);
    await new Promise((r) => setTimeout(r, 50));
    expect(action).not.toHaveBeenCalled();
  });

  it("shows an approved report read-only, without the draft label", () => {
    render(
      <ReportPanel
        sessionId="sess"
        report={{
          ...DRAFT,
          status: "approved",
          final_text: "Final report.",
          approved_at: "2026-12-07T03:00:00Z",
          edit_seconds: 125,
        }}
      />,
    );
    expect(screen.getByTestId("report-approved")).toHaveTextContent("Final report.");
    expect(screen.getByTestId("report-approved")).toHaveTextContent("2 min");
    expect(screen.getByTestId("report-export")).toHaveAttribute(
      "href",
      "/slp/sessions/sess/report",
    );
    expect(screen.queryByTestId("draft-label")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
  });

  it("offers to draft the report when there is none", async () => {
    const { action, forms } = recorder();
    render(<ReportPanel sessionId="sess" report={null} generateAction={action} />);
    fireEvent.click(screen.getByRole("button", { name: "Draft the report" }));
    await waitFor(() => expect(forms).toHaveLength(1));
    expect(forms[0].get("sessionId")).toBe("sess");
  });
});
