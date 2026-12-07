import type { MouthShape } from "@/lib/mascot/lipsync";

/**
 * Front view of the mascot: an original, simple placeholder character
 * (PRD section 12: placeholder SVGs until the team's art is ready).
 * The mouth shows one of the Rhubarb shapes A–H or X.
 */

const LIP = "#5b1f2b";
const MOUTH = "#4a1520";
const TONGUE = "#e8737f";
const TEETH = "#ffffff";

function Mouth({ shape }: { shape: MouthShape }) {
  switch (shape) {
    case "A": // closed lips: p, b, m
      return (
        <path
          d="M84 140 Q100 143 116 140"
          stroke={LIP}
          strokeWidth={6}
          strokeLinecap="round"
          fill="none"
        />
      );
    case "B": // slightly open, teeth together
      return (
        <g>
          <ellipse cx={100} cy={140} rx={17} ry={6} fill={MOUTH} />
          <rect x={87} y={137} width={26} height={5} rx={2} fill={TEETH} />
        </g>
      );
    case "C": // open
      return (
        <g>
          <ellipse cx={100} cy={141} rx={16} ry={10} fill={MOUTH} />
          <ellipse cx={100} cy={147} rx={9} ry={3.5} fill={TONGUE} />
        </g>
      );
    case "D": // wide open
      return (
        <g>
          <ellipse cx={100} cy={143} rx={19} ry={16} fill={MOUTH} />
          <rect x={89} y={127} width={22} height={4} rx={2} fill={TEETH} />
          <ellipse cx={100} cy={152} rx={12} ry={5} fill={TONGUE} />
        </g>
      );
    case "E": // rounded
      return <ellipse cx={100} cy={141} rx={11} ry={12} fill={MOUTH} />;
    case "F": // puckered
      return (
        <g>
          <ellipse cx={100} cy={140} rx={8} ry={8} fill={LIP} />
          <ellipse cx={100} cy={140} rx={4} ry={4.5} fill={MOUTH} />
        </g>
      );
    case "G": // upper teeth on lower lip: f, v
      return (
        <g>
          <ellipse cx={100} cy={141} rx={15} ry={6} fill={MOUTH} />
          <rect x={89} y={135} width={22} height={6} rx={2} fill={TEETH} />
          <path
            d="M86 144 Q100 148 114 144"
            stroke={LIP}
            strokeWidth={4}
            strokeLinecap="round"
            fill="none"
          />
        </g>
      );
    case "H": // tongue raised: l
      return (
        <g>
          <ellipse cx={100} cy={142} rx={16} ry={12} fill={MOUTH} />
          <path d="M90 153 Q92 134 100 132 Q108 134 110 153 Z" fill={TONGUE} />
        </g>
      );
    case "X": // rest
    default:
      return (
        <path
          d="M86 137 Q100 147 114 137"
          stroke={LIP}
          strokeWidth={5}
          strokeLinecap="round"
          fill="none"
        />
      );
  }
}

export function MascotFront({
  shape = "X",
  mood = "idle",
  className,
}: {
  shape?: MouthShape;
  mood?: "idle" | "happy";
  className?: string;
}) {
  return (
    <svg viewBox="0 0 200 200" className={className} aria-hidden="true" data-mouth={shape}>
      {/* ears */}
      <path d="M48 62 L42 22 L80 44 Z" fill="#3fa79a" />
      <path d="M152 62 L158 22 L120 44 Z" fill="#3fa79a" />
      {/* body */}
      <circle cx={100} cy={110} r={80} fill="#5ec4b6" />
      <ellipse cx={100} cy={150} rx={48} ry={30} fill="#8fd9cd" />
      {/* eyes */}
      {mood === "happy" ? (
        <g stroke="#1f2a37" strokeWidth={5} strokeLinecap="round" fill="none">
          <path d="M62 92 Q75 78 88 92" />
          <path d="M112 92 Q125 78 138 92" />
        </g>
      ) : (
        <g>
          <circle cx={75} cy={92} r={15} fill="#ffffff" />
          <circle cx={125} cy={92} r={15} fill="#ffffff" />
          <circle cx={78} cy={94} r={7} fill="#1f2a37" />
          <circle cx={128} cy={94} r={7} fill="#1f2a37" />
          <circle cx={80} cy={91} r={2.5} fill="#ffffff" />
          <circle cx={130} cy={91} r={2.5} fill="#ffffff" />
        </g>
      )}
      {/* cheeks */}
      <circle cx={58} cy={122} r={9} fill="#f6a5b0" opacity={0.7} />
      <circle cx={142} cy={122} r={9} fill="#f6a5b0" opacity={0.7} />
      <g data-shape={shape}>
        <Mouth shape={shape} />
      </g>
    </svg>
  );
}
