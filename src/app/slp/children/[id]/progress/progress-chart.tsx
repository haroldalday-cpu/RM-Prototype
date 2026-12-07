"use client";

import { useState } from "react";
import { stageName } from "@/config/stages";
import { linearFit } from "@/lib/analytics/trend";

export type ChartPoint = {
  number: number;
  date: string;
  percentCorrect: number;
  byStage: { stage: number; trials: number; percentCorrect: number }[];
};

/** Fixed colour per stage (colour follows the stage, never its rank). Validated palette slots 1 to 4. */
export const STAGE_COLOR: Record<number, string> = {
  1: "#257de0",
  2: "#f47230",
  3: "#00b894",
  4: "#f2a600",
};
// Drawn under the stage lines, so a session with one stage shows that stage's colour.
const OVERALL_COLOR = "#a1a1aa";
const TREND_COLOR = "#52525b";
const GRID_COLOR = "#e4e4e7";

const W = 640;
const H = 260;
const M = { top: 12, right: 16, bottom: 36, left: 40 };
const PW = W - M.left - M.right;
const PH = H - M.top - M.bottom;

/** % correct per session, by stage, with the overall line and its trend (F8). */
export function ProgressChart({ points, soundIpa }: { points: ChartPoint[]; soundIpa: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const n = points.length;
  const x = (num: number) => M.left + (n <= 1 ? PW / 2 : ((num - 1) / (n - 1)) * PW);
  const y = (pct: number) => M.top + PH - (pct / 100) * PH;

  const stages = [...new Set(points.flatMap((p) => p.byStage.map((s) => s.stage)))].sort();
  const stageSeries = stages.map((stage) => ({
    stage,
    pts: points.flatMap((p) => {
      const s = p.byStage.find((b) => b.stage === stage);
      return s ? [{ number: p.number, pct: s.percentCorrect }] : [];
    }),
  }));
  const fit = n >= 3 ? linearFit(points.map((p) => p.percentCorrect)) : null;
  const path = (pts: { number: number; pct: number }[]) =>
    pts.map((p, i) => `${i ? "L" : "M"}${x(p.number)},${y(p.pct)}`).join("");
  const hovered = hover === null ? null : points[hover - 1];
  const title = `% correct per session for /${soundIpa}/`;

  return (
    <figure className="flex flex-col gap-2">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-800" aria-label="Legend">
        <li className="flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4" style={{ background: OVERALL_COLOR }} />
          All stages
        </li>
        {stageSeries.map((s) => (
          <li key={s.stage} className="flex items-center gap-1.5">
            <span
              className="inline-block size-2.5 rounded-full"
              style={{ background: STAGE_COLOR[s.stage] }}
            />
            Stage {s.stage}
          </li>
        ))}
        {fit ? (
          <li className="flex items-center gap-1.5">
            <span
              className="inline-block w-4 border-t-2 border-dashed"
              style={{ borderColor: TREND_COLOR }}
            />
            Trend (all stages)
          </li>
        ) : null}
      </ul>

      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full max-w-3xl"
          role="img"
          aria-label={`${title}. Table below.`}
          onMouseLeave={() => setHover(null)}
        >
          {[0, 25, 50, 75, 100].map((v) => (
            <g key={v}>
              <line
                x1={M.left}
                x2={W - M.right}
                y1={y(v)}
                y2={y(v)}
                stroke={GRID_COLOR}
                strokeWidth={1}
              />
              <text
                x={M.left - 6}
                y={y(v)}
                dy="0.32em"
                textAnchor="end"
                className="fill-zinc-600 text-[11px]"
              >
                {v}%
              </text>
            </g>
          ))}
          {points.map((p) => (
            <text
              key={p.number}
              x={x(p.number)}
              y={H - M.bottom + 16}
              textAnchor="middle"
              className="fill-zinc-600 text-[11px]"
            >
              {p.number}
            </text>
          ))}
          <text
            x={M.left + PW / 2}
            y={H - 4}
            textAnchor="middle"
            className="fill-zinc-600 text-[11px]"
          >
            Session
          </text>

          {hovered ? (
            <line
              x1={x(hovered.number)}
              x2={x(hovered.number)}
              y1={M.top}
              y2={M.top + PH}
              stroke="#a1a1aa"
              strokeWidth={1}
            />
          ) : null}

          {fit ? (
            <line
              x1={x(1)}
              x2={x(n)}
              y1={y(Math.min(100, Math.max(0, fit.intercept + fit.slope)))}
              y2={y(Math.min(100, Math.max(0, fit.intercept + fit.slope * n)))}
              stroke={TREND_COLOR}
              strokeWidth={2}
              strokeDasharray="6 4"
            />
          ) : null}

          <path
            d={path(points.map((p) => ({ number: p.number, pct: p.percentCorrect })))}
            fill="none"
            stroke={OVERALL_COLOR}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {points.map((p) => (
            <circle
              key={p.number}
              cx={x(p.number)}
              cy={y(p.percentCorrect)}
              r={hover === p.number ? 5 : 4}
              fill={OVERALL_COLOR}
              stroke="#fff"
              strokeWidth={2}
            />
          ))}

          {stageSeries.map((s) => (
            <g key={s.stage}>
              <path
                d={path(s.pts)}
                fill="none"
                stroke={STAGE_COLOR[s.stage]}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {s.pts.map((p) => (
                <circle
                  key={p.number}
                  cx={x(p.number)}
                  cy={y(p.pct)}
                  r={4}
                  fill={STAGE_COLOR[s.stage]}
                  stroke="#fff"
                  strokeWidth={2}
                />
              ))}
            </g>
          ))}

          {/* Hit targets: one full-height column per session. */}
          {points.map((p) => (
            <rect
              key={p.number}
              x={x(p.number) - (n <= 1 ? PW / 2 : PW / (n - 1) / 2)}
              y={M.top}
              width={n <= 1 ? PW : PW / (n - 1)}
              height={PH}
              fill="transparent"
              onMouseEnter={() => setHover(p.number)}
              onTouchStart={() => setHover(p.number)}
            />
          ))}
        </svg>

        {hovered ? (
          <div
            role="status"
            className="pointer-events-none absolute top-2 rounded-md border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 shadow"
            style={{
              left: `${(x(hovered.number) / W) * 100}%`,
              transform:
                hovered.number > n / 2 ? "translateX(calc(-100% - 8px))" : "translateX(8px)",
            }}
          >
            <p className="font-semibold">
              Session {hovered.number} · {hovered.date}
            </p>
            <p>All stages: {hovered.percentCorrect}%</p>
            {hovered.byStage.map((s) => (
              <p key={s.stage} className="flex items-center gap-1.5">
                <span
                  className="inline-block size-2 rounded-full"
                  style={{ background: STAGE_COLOR[s.stage] }}
                />
                Stage {s.stage}: {s.percentCorrect}% ({s.trials} trials)
              </p>
            ))}
          </div>
        ) : null}
      </div>

      <details className="max-w-3xl">
        <summary className="cursor-pointer text-sm text-teal-800 underline">Table view</summary>
        <table
          className="mt-2 w-full border-collapse text-left text-sm"
          data-testid="progress-table"
        >
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr className="border-b border-zinc-300 text-zinc-700">
              <th scope="col" className="py-1 pr-3 font-medium">
                Session
              </th>
              <th scope="col" className="py-1 pr-3 font-medium">
                Date
              </th>
              <th scope="col" className="py-1 pr-3 font-medium">
                All stages
              </th>
              {stages.map((s) => (
                <th key={s} scope="col" className="py-1 pr-3 font-medium">
                  {stageName(s)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.number} className="border-b border-zinc-200 text-zinc-900">
                <td className="py-1 pr-3">{p.number}</td>
                <td className="py-1 pr-3">{p.date}</td>
                <td className="py-1 pr-3">{p.percentCorrect}%</td>
                {stages.map((s) => {
                  const b = p.byStage.find((v) => v.stage === s);
                  return (
                    <td key={s} className="py-1 pr-3">
                      {b ? `${b.percentCorrect}% (${b.trials})` : "—"}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
