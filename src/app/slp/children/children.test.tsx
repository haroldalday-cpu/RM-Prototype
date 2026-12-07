import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { FormState } from "@/lib/form-state";
import type { ChildField } from "@/lib/validation/child";
import { ChildForm, INCLUSION_TEXT } from "./child-form";
import { ChildTable } from "./child-table";

describe("ChildForm (F2)", () => {
  it("create mode asks for alias, age, repair date, notes and both confirmations, never a name", () => {
    render(
      <ChildForm
        mode="create"
        action={vi.fn()}
        initial={{ aliasCode: "C-0007" }}
        today="2026-12-07"
      />,
    );
    expect(screen.getByLabelText("Alias code")).toHaveValue("C-0007");
    expect(screen.getByLabelText("Age (years)")).toBeRequired();
    expect(screen.getByLabelText("Repair date (optional)")).toHaveAttribute("max", "2026-12-07");
    expect(screen.getByLabelText("Notes (optional)")).toBeInTheDocument();

    const consent = screen.getByLabelText("Parent/guardian consent on file");
    const inclusion = screen.getByLabelText(INCLUSION_TEXT);
    for (const box of [consent, inclusion]) {
      expect(box).toHaveAttribute("type", "checkbox");
      expect(box).toBeRequired();
      expect(box).not.toBeChecked();
    }

    expect(screen.queryByLabelText(/name/i)).toBeNull();
  });

  it("shows field errors returned by the server action", async () => {
    const action = vi.fn(async (): Promise<FormState<ChildField>> => ({
      errors: { consentOnFile: "Confirm that parent or guardian consent is on file." },
      values: { aliasCode: "C-0007", ageYears: "5" },
    }));
    render(
      <ChildForm
        mode="create"
        action={action}
        initial={{ aliasCode: "C-0007" }}
        today="2026-12-07"
      />,
    );
    fireEvent.submit(screen.getByRole("button", { name: "Create profile" }).closest("form")!);

    await waitFor(() =>
      expect(
        screen.getByText("Confirm that parent or guardian consent is on file."),
      ).toBeInTheDocument(),
    );
    expect(screen.getByLabelText("Parent/guardian consent on file")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("edit mode does not offer to change the alias or the confirmations", () => {
    render(
      <ChildForm
        mode="edit"
        action={vi.fn()}
        initial={{ aliasCode: "C-0007", ageYears: 5, repairDate: "2023-03-15", notes: "x" }}
        today="2026-12-07"
      />,
    );
    expect(screen.queryByLabelText("Alias code")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByLabelText("Age (years)")).toHaveValue("5");
  });
});

describe("ChildTable (F2)", () => {
  it("lists children by alias code, linking to their profile", () => {
    render(
      <ChildTable
        emptyText="none"
        items={[
          { id: "a", alias_code: "C-0001", age_years: 4, repair_date: null },
          { id: "b", alias_code: "C-0002", age_years: 6, repair_date: "2022-01-10" },
        ]}
      />,
    );
    const headers = screen.getAllByRole("columnheader").map((h) => h.textContent);
    expect(headers).toEqual(["Alias code", "Age", "Repair date"]);
    expect(screen.getByRole("link", { name: "C-0001" })).toHaveAttribute("href", "/slp/children/a");
    expect(screen.getByRole("link", { name: "C-0002" })).toBeInTheDocument();
  });

  it("shows the empty text when there are no children", () => {
    render(<ChildTable emptyText="No children yet." items={[]} />);
    expect(screen.getByText("No children yet.")).toBeInTheDocument();
  });
});
