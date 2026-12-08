import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { EvaluationSummary } from "@/lib/research/dataset";
import { SummaryView } from "./summary-view";

const SUMMARY: EvaluationSummary = {
  participants: 3,
  sessionsEnded: 12,
  trials: 240,
  predictions: {
    total: 5,
    withActual: 4,
    mae: 6.25,
    byMethod: [
      { method: "trend", predictions: 3, mae: 7 },
      { method: "ml", predictions: 1, mae: 4 },
    ],
  },
  reports: {
    drafted: 4,
    approved: 3,
    meanEditSeconds: 95.5,
    medianEditSeconds: 80,
    percentEdited: 66.7,
    meanPercentChanged: 12.4,
    summarySources: { generated: 3, not_configured: 1 },
  },
  clips: { approved: 10, rejected: 2, rejectedWithNote: 2 },
  events: { trial_rated: 240, session_started: 12 },
};

describe("SummaryView", () => {
  it("shows prediction error, edit time, clip reviews and event counts", () => {
    render(<SummaryView summary={SUMMARY} />);
    expect(screen.getByTestId("mae")).toHaveTextContent("6.25 points");
    expect(screen.getByText("Mean absolute error, ML method (1)")).toBeInTheDocument();
    expect(screen.getByTestId("mean-edit-seconds")).toHaveTextContent("95.5 s");
    expect(screen.getByText("No language model configured")).toBeInTheDocument();
    expect(screen.getByText("Pipeline clips rejected")).toBeInTheDocument();
    expect(screen.getByTestId("event-trial_rated")).toHaveTextContent("240");
    expect(screen.getByTestId("event-report_approved")).toHaveTextContent("0");
  });

  it("shows n/a when there is nothing to compare yet", () => {
    render(
      <SummaryView
        summary={{
          ...SUMMARY,
          predictions: { total: 0, withActual: 0, mae: null, byMethod: [] },
          reports: { ...SUMMARY.reports, meanEditSeconds: null },
        }}
      />,
    );
    expect(screen.getByTestId("mae")).toHaveTextContent("n/a");
    expect(screen.getByTestId("mean-edit-seconds")).toHaveTextContent("n/a");
  });
});
