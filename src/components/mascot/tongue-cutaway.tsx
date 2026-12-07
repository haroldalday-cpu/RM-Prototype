import type { TongueViewKey } from "@/lib/live/protocol";

/**
 * Side (sagittal) cutaway showing where the tongue or lips make contact for the
 * target sound. Placeholder drawings (PRD section 12), one per place of
 * articulation, keyed by target_sound.tongue_view_key.
 */

type View = { tongue: string; contact: [number, number]; lipsClosed: boolean; airflow?: string };

const TONGUE_REST =
  "M74 190 C74 150 95 126 130 122 C142 121 148 124 145 128 C130 134 100 150 94 190 Z";

export const TONGUE_VIEWS: Record<string, View> = {
  // p, b: lips close; tongue rests low.
  "bilabial-stop": { tongue: TONGUE_REST, contact: [167, 114], lipsClosed: true },
  // t, d: tongue tip presses the ridge behind the upper teeth.
  "alveolar-stop": {
    tongue:
      "M74 190 C74 150 92 122 118 114 C130 108 138 100 142 99 C146 101 144 108 138 114 C120 128 100 150 94 190 Z",
    contact: [142, 99],
    lipsClosed: false,
  },
  // k, g: back of the tongue lifts to the soft palate.
  "velar-stop": {
    tongue:
      "M74 190 C72 140 78 96 92 92 C108 90 125 112 140 122 C146 125 146 129 140 130 C120 136 100 150 94 190 Z",
    contact: [90, 92],
    lipsClosed: false,
  },
  // s: tongue tip close to the ridge with a narrow gap; air flows out.
  "alveolar-fricative": {
    tongue:
      "M74 190 C74 150 92 124 118 117 C130 112 136 106 139 104 C143 106 142 111 136 116 C120 129 100 150 94 190 Z",
    contact: [141, 100],
    lipsClosed: false,
    airflow: "M143 102 C152 104 160 108 178 112",
  },
};

export function TongueCutaway({
  viewKey,
  active = false,
  className,
}: {
  viewKey: TongueViewKey;
  active?: boolean;
  className?: string;
}) {
  const view = TONGUE_VIEWS[viewKey] ?? { tongue: TONGUE_REST, contact: [0, 0], lipsClosed: false };
  const known = viewKey in TONGUE_VIEWS;

  return (
    <svg viewBox="0 0 200 200" className={className} aria-hidden="true" data-view={viewKey}>
      {/* head in profile, facing right */}
      <path
        d="M40 20 C110 5 165 30 168 80 L172 98 C176 104 176 108 170 110 L172 118 C176 122 175 127 168 129 C170 140 165 155 150 160 L120 175 L118 195 L60 195 C60 175 45 150 40 120 Z"
        fill="#f5d6c6"
        stroke="#c79a85"
        strokeWidth={2}
      />
      {/* mouth and throat */}
      <path
        d="M158 109 L150 104 L140 97 C125 87 105 83 90 87 C80 91 74 99 72 112 L70 192 L94 192 C94 160 110 142 140 133 L158 121 Z"
        fill="#7a2e3a"
      />
      {/* teeth */}
      <rect x={146} y={99} width={7} height={9} rx={2} fill="#ffffff" />
      <rect x={146} y={121} width={7} height={8} rx={2} fill="#ffffff" />
      {/* lips */}
      <ellipse cx={164} cy={view.lipsClosed ? 110 : 106} rx={8} ry={5} fill="#d9707e" />
      <ellipse cx={164} cy={view.lipsClosed ? 118 : 124} rx={8} ry={5} fill="#d9707e" />
      {/* tongue */}
      <path d={view.tongue} fill="#e8737f" stroke="#c4505d" strokeWidth={1.5} />
      {view.airflow ? (
        <path
          d={view.airflow}
          stroke="#2b6cb0"
          strokeWidth={3}
          strokeDasharray="5 4"
          fill="none"
          className={active ? "animate-airflow" : undefined}
        />
      ) : null}
      {known ? (
        <circle
          cx={view.contact[0]}
          cy={view.contact[1]}
          r={8}
          fill="none"
          stroke="#f59e0b"
          strokeWidth={3}
          className={active ? "animate-contact" : undefined}
          data-contact
        />
      ) : null}
    </svg>
  );
}
