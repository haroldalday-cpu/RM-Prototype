import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StatusBadge } from "./status-badge";
import { ItemForm } from "./item-form";

describe("ItemForm (F3)", () => {
  it("shows position and picture fields only from stage 3", () => {
    render(<ItemForm mode="create" action={vi.fn()} initial={{ stage: 1 }} />);
    expect(screen.queryByLabelText(/Position of the target sound/)).toBeNull();
    expect(screen.queryByLabelText("Picture")).toBeNull();

    fireEvent.change(screen.getByLabelText("Stage"), { target: { value: "3" } });
    expect(screen.getByLabelText("Position of the target sound")).toBeInTheDocument();
    expect(screen.getByLabelText("Picture")).toHaveAttribute(
      "accept",
      "image/png,image/jpeg,image/webp",
    );

    fireEvent.change(screen.getByLabelText("Stage"), { target: { value: "4" } });
    expect(screen.getByLabelText("Position of the target sound (optional)")).toBeInTheDocument();
  });

  it("warns in edit mode that changing the text or IPA needs a new clip", () => {
    render(
      <ItemForm
        mode="edit"
        action={vi.fn()}
        initial={{ stage: 2, text: "pa", ipa: "pɑ", active: true }}
      />,
    );
    expect(
      screen.getAllByText(/Changing it means the item needs a new clip and approval/),
    ).toHaveLength(2);
    expect(screen.getByLabelText("Text")).toHaveValue("pa");
    expect(screen.getByLabelText("Pronunciation in IPA (optional)")).toHaveValue("pɑ");
    expect(screen.getByRole("checkbox", { name: /Active/ })).toBeChecked();
  });
});

describe("StatusBadge", () => {
  it('labels unapproved items "Clip pending approval"', () => {
    render(<StatusBadge status="pending" />);
    expect(screen.getByText("Clip pending approval")).toBeInTheDocument();
  });
});
