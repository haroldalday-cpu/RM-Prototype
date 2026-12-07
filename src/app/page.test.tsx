import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Home from "./page";

describe("Home page", () => {
  it("shows the product name and the SLP-decides principle", () => {
    render(<Home />);
    expect(screen.getByRole("heading", { name: "Articulation Therapy Tool" })).toBeInTheDocument();
    expect(screen.getByText(/AI assists, the SLP decides/)).toBeInTheDocument();
  });
});
