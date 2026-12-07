import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { FormState } from "@/lib/form-state";
import { ClipReview, type ClipForReview } from "./clip-review";

vi.mock("./actions", () => ({ reviewClip: vi.fn() }));

const CLIP: ClipForReview = {
  clipId: "clip-1",
  itemId: "item-1",
  stage: 2,
  audioUrl: null,
  mouthTrack: [
    { t: 0, shape: "X" },
    { t: 0.1, shape: "A" },
  ],
  tongueViewKey: "bilabial-stop",
};

function setup() {
  const forms: FormData[] = [];
  const action = vi.fn(async (_s: FormState, f: FormData): Promise<FormState> => {
    forms.push(f);
    return { success: "ok" };
  });
  render(<ClipReview clip={CLIP} action={action} />);
  return { forms };
}

describe("ClipReview (F4)", () => {
  it("shows both mascot views and a play button", () => {
    setup();
    const preview = screen.getByTestId("clip-preview");
    expect(preview.querySelectorAll("svg").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("button", { name: "Play clip" })).toBeInTheDocument();
    expect(screen.getByText(/No audio file/)).toBeInTheDocument();
  });

  it("sends the decision the reviewer pressed, with the note", async () => {
    const { forms } = setup();
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: "Vowel too long." } });
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    await waitFor(() => expect(forms).toHaveLength(1));
    expect(forms[0].get("intent")).toBe("reject");
    expect(forms[0].get("clipId")).toBe("clip-1");
    expect(forms[0].get("note")).toBe("Vowel too long.");

    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(forms).toHaveLength(2));
    expect(forms[1].get("intent")).toBe("approve");
  });
});
