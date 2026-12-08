/**
 * Accessibility pass (PRD section 9) on the main screens, rendered as
 * components so it runs without a database: names, labels, roles, ARIA and
 * table structure (WCAG 2.1 A and AA rules in axe-core). Colour contrast needs
 * a real browser, so it is checked in e2e/a11y.spec.ts instead.
 */
import { act, render } from "@testing-library/react";
import axe from "axe-core";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChildView } from "@/app/child/[pairCode]/child-view";
import { ChildForm } from "@/app/slp/children/child-form";
import { ChildTable } from "@/app/slp/children/child-table";
import { PredictionPanel } from "@/app/slp/children/[id]/progress/prediction-panel";
import { ProgressChart } from "@/app/slp/children/[id]/progress/progress-chart";
import { ItemForm } from "@/app/slp/library/item-form";
import { ClipReview } from "@/app/slp/library/review/clip-review";
import { SummaryView } from "@/app/slp/research/summary-view";
import { LiveSession } from "@/app/slp/sessions/[id]/live-session";
import { PrintableReport } from "@/app/slp/sessions/[id]/report/printable-report";
import { ReportPanel } from "@/app/slp/sessions/[id]/report-panel";
import type { OpenChannel } from "@/lib/live/channel";
import { memoryRatingStore } from "@/lib/live/rating-queue";
import type { SessionApi } from "@/lib/live/session-api";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/app/slp/sessions/[id]/report-actions", () => ({
  generateReport: vi.fn(),
  generateReportFromForm: vi.fn(),
  saveReport: vi.fn(),
}));
vi.mock("@/app/slp/children/[id]/progress/actions", () => ({
  refreshPrediction: vi.fn(),
  refreshPredictionForSession: vi.fn(),
  markPredictionSeen: vi.fn(),
}));
vi.mock("@/app/slp/library/review/actions", () => ({ reviewClip: vi.fn() }));
vi.mock("@/app/slp/library/actions", () => ({}));
vi.mock("qrcode", () => ({ default: { toString: vi.fn().mockResolvedValue("<svg></svg>") } }));

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
});

async function violations(ui: ReactElement): Promise<string[]> {
  const { container } = render(ui);
  // Let effects (QR code, stored ratings) settle before checking.
  await act(async () => undefined);
  const result = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
  );
}

const noopChannel: OpenChannel = () => ({
  send: () => undefined,
  close: () => undefined,
});

const api: SessionApi = {
  start: async () => undefined,
  setCurrent: async () => undefined,
  rate: async () => undefined,
  advanceStage: async () => undefined,
  saveRemarks: async () => undefined,
  end: async () => undefined,
};

const clip = { audio_path: "placeholder/x.mp3", mouth_track: [], tongue_view_key: "bilabial-stop" };

describe("accessibility of the main screens (WCAG 2.1 AA rules)", () => {
  it("finds a problem when there is one (control)", async () => {
    expect(
      await violations(
        <div>
          <button type="button" />
          <input />
        </div>,
      ),
    ).toEqual([expect.stringMatching(/^button-name/), expect.stringMatching(/^label/)]);
  });

  it("live session (SLP device)", async () => {
    expect(
      await violations(
        <LiveSession
          session={{
            id: "sess",
            pairCode: "K7MP2Q",
            status: "live",
            currentStage: 1,
            currentItemId: "a",
            remarks: "",
            plannedItemIds: [],
          }}
          childId="child"
          childAlias="C-0007"
          sound={{ id: "snd", ipa: "p", label: "p as in pig" }}
          slpId="slp"
          items={[
            { id: "a", stage: 1, text: "p", word_position: null, picture_path: null, clip },
            { id: "b", stage: 2, text: "pa", word_position: null, picture_path: null, clip },
          ]}
          trials={[]}
          api={api}
          openChannel={noopChannel}
          ratingStore={memoryRatingStore()}
        />,
      ),
    ).toEqual([]);
  });

  it("child practice view", async () => {
    expect(await violations(<ChildView pairCode="K7MP2Q" openChannel={noopChannel} />)).toEqual([]);
  });

  it("child form and child list", async () => {
    expect(
      await violations(
        <>
          <ChildForm
            mode="create"
            action={vi.fn()}
            initial={{ aliasCode: "C-0007" }}
            today="2026-12-08"
          />
          <ChildTable
            emptyText="none"
            items={[{ id: "a", alias_code: "C-0001", age_years: 4, repair_date: null }]}
          />
        </>,
      ),
    ).toEqual([]);
  });

  it("content item form", async () => {
    expect(
      await violations(<ItemForm mode="create" action={vi.fn()} initial={{ stage: 3 }} />),
    ).toEqual([]);
  });

  it("clip review", async () => {
    expect(
      await violations(
        <ClipReview
          clip={{
            clipId: "c",
            itemId: "i",
            stage: 2,
            audioUrl: null,
            mouthTrack: [{ t: 0, shape: "X" }],
            tongueViewKey: "bilabial-stop",
          }}
          action={vi.fn()}
        />,
      ),
    ).toEqual([]);
  });

  it("report draft editor and approved report", async () => {
    const report = {
      draft_text: "Session report\n\nSummary\nThe child practised.",
      final_text: null,
      status: "draft" as const,
      draft_generated_at: "2026-12-08T01:00:00Z",
      approved_at: null,
      edit_seconds: null,
    };
    expect(await violations(<ReportPanel sessionId="s" report={report} />)).toEqual([]);
    expect(
      await violations(
        <ReportPanel
          sessionId="s"
          report={{
            ...report,
            status: "approved",
            final_text: "Final.",
            approved_at: "2026-12-08T02:00:00Z",
            edit_seconds: 90,
          }}
        />,
      ),
    ).toEqual([]);
    expect(
      await violations(
        <PrintableReport
          finalText="Final."
          approvedAt="2026-12-08T02:00:00Z"
          slp={{ fullName: "Ana Reyes", licenseNo: "0012345" }}
        />,
      ),
    ).toEqual([]);
  });

  it("progress chart and prediction", async () => {
    const points = [1, 2, 3, 4].map((n) => ({
      number: n,
      date: `2026-11-0${n}`,
      percentCorrect: 30 + n * 10,
      byStage: [{ stage: n < 3 ? 1 : 2, trials: 20, percentCorrect: 30 + n * 10 }],
    }));
    expect(
      await violations(
        <>
          <ProgressChart points={points} soundIpa="p" />
          <PredictionPanel
            childId="c"
            soundId="s"
            sessions={4}
            prediction={{
              id: "pred",
              generated_at: "2026-12-07T02:00:00Z",
              method: "trend",
              trend_slope: 4.6,
              predicted_next: 70.2,
              plateau_flag: true,
              confidence: "moderate",
              seen_by_slp_at: "2026-12-07T03:00:00Z",
              sessions_used: 4,
              fallback_reason: null,
            }}
            stale={false}
            refreshAction={vi.fn(async () => "existing" as const)}
            seenAction={vi.fn(async () => undefined)}
          />
        </>,
      ),
    ).toEqual([]);
  });

  it("research summary", async () => {
    expect(
      await violations(
        <SummaryView
          summary={{
            participants: 1,
            sessionsEnded: 3,
            trials: 60,
            predictions: { total: 1, withActual: 1, mae: 5, byMethod: [] },
            reports: {
              drafted: 1,
              approved: 1,
              meanEditSeconds: 90,
              medianEditSeconds: 90,
              percentEdited: 100,
              meanPercentChanged: 10,
              summarySources: { generated: 1 },
            },
            clips: { approved: 1, rejected: 0, rejectedWithNote: 0 },
            events: {},
          }}
        />,
      ),
    ).toEqual([]);
  });
});
