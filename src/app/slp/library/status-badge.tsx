import { STATUS_LABEL, type ItemStatus } from "@/lib/content-shared";

const STYLE: Record<ItemStatus, string> = {
  ready: "bg-teal-50 text-teal-900 border-teal-300",
  pending: "bg-amber-50 text-amber-900 border-amber-300",
  inactive: "bg-zinc-100 text-zinc-800 border-zinc-300",
};

export function StatusBadge({ status }: { status: ItemStatus }) {
  return (
    <span
      className={`inline-block rounded border px-2 py-0.5 text-xs font-medium ${STYLE[status]}`}
    >
      {STATUS_LABEL[status]}
    </span>
  );
}
