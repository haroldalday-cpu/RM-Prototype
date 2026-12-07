import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PredictionPanel, type PredictionView } from "./prediction-panel";
import { ProgressChart } from "./progress-chart";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("./actions", () => ({ refreshPrediction: vi.fn(), markPredictionSeen: vi.fn() }));

const PREDICTION: PredictionView = {
  id: "pred",
  generated_at: "2026-12-07T02:00:00Z",
  method: "trend",
  trend_slope: 4.6,
  predicted_next: 70.2,
  plateau_flag: true,
  confidence: "moderate",
  seen_by_slp_at: null,
  sessions_used: 8,
  fallback_reason: "too_few_training_rows",
};

function panel(over: Partial<Parameters<typeof PredictionPanel>[0]> = {}) {
  const refreshAction = vi.fn(async () => "created");
  const seenAction = vi.fn(async () => undefined);
  render(
    <PredictionPanel
      childId="c"
      soundId="s"
      sessions={8}
      prediction={PREDICTION}
      stale={false}
      refreshAction={refreshAction}
      seenAction={seenAction}
      {...over}
    />,
  );
  return { refreshAction, seenAction };
}

beforeEach(() => vi.clearAllMocks());

describe("PredictionPanel (F8)", () => {
  it("labels the prediction as decision support and shows trend, plateau and method", () => {
    panel();
    expect(screen.getByText("Decision support. The SLP decides.")).toBeInTheDocument();
    expect(screen.getByTestId("trend-direction")).toHaveTextContent(
      "Improving (+4.6 points per session)",
    );
    expect(screen.getByTestId("plateau-flag")).toHaveTextContent("Possible plateau");
    expect(screen.getByTestId("prediction-method")).toHaveTextContent("Trend (linear regression)");
    expect(screen.getByText(/ML needs at least 30 training rows/)).toBeInTheDocument();
  });

  it("shows the ML method by name", () => {
    panel({
      prediction: { ...PREDICTION, method: "ml", plateau_flag: false, fallback_reason: null },
    });
    expect(screen.getByTestId("prediction-method")).toHaveTextContent("ML (random forest)");
    expect(screen.queryByTestId("plateau-flag")).not.toBeInTheDocument();
  });

  it("logs the first view only", async () => {
    const { seenAction } = panel();
    await waitFor(() => expect(seenAction).toHaveBeenCalledWith("pred"));
    const again = panel({ prediction: { ...PREDICTION, seen_by_slp_at: "2026-12-07T03:00:00Z" } });
    await new Promise((r) => setTimeout(r, 20));
    expect(again.seenAction).not.toHaveBeenCalled();
  });

  it("asks for a new prediction once when a newer session exists", async () => {
    const { refreshAction } = panel({ prediction: null, stale: true });
    await waitFor(() => expect(refreshAction).toHaveBeenCalledWith("c", "s"));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(refreshAction).toHaveBeenCalledTimes(1);
  });

  it("waits for 3 sessions before showing a trend", () => {
    const { refreshAction } = panel({ sessions: 2, prediction: null, stale: true });
    expect(screen.getByTestId("trend-not-yet")).toHaveTextContent("Sessions so far: 2");
    expect(refreshAction).not.toHaveBeenCalled();
  });
});

describe("ProgressChart", () => {
  const points = [1, 2, 3].map((n) => ({
    number: n,
    date: `2026-11-0${n}`,
    percentCorrect: 30 + n * 10,
    byStage: [{ stage: n < 3 ? 1 : 2, trials: 20, percentCorrect: 30 + n * 10 }],
  }));

  it("draws a legend per stage and a table view", () => {
    render(<ProgressChart points={points} soundIpa="p" />);
    const legend = screen.getByRole("list", { name: "Legend" });
    expect(legend).toHaveTextContent("All stages");
    expect(legend).toHaveTextContent("Stage 1");
    expect(legend).toHaveTextContent("Stage 2");
    expect(legend).toHaveTextContent("Trend (all stages)");
    const rows = screen.getByTestId("progress-table").querySelectorAll("tbody tr");
    expect(rows).toHaveLength(3);
    expect(rows[2]).toHaveTextContent("60%");
  });

  it("shows a tooltip for the hovered session", () => {
    const { container } = render(<ProgressChart points={points} soundIpa="p" />);
    const targets = container.querySelectorAll("rect[fill='transparent']");
    fireEvent.mouseEnter(targets[1]);
    expect(screen.getByRole("status")).toHaveTextContent("Session 2 · 2026-11-02");
    expect(screen.getByRole("status")).toHaveTextContent("Stage 1: 50% (20 trials)");
  });
});
