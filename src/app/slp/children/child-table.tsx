import Link from "next/link";

export type ChildListItem = {
  id: string;
  alias_code: string;
  age_years: number;
  repair_date: string | null;
};

/** Children by alias code only. There is no name to show, by design (principle 5). */
export function ChildTable({ items, emptyText }: { items: ChildListItem[]; emptyText: string }) {
  if (items.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-zinc-300 p-6 text-zinc-700">
        {emptyText}
      </p>
    );
  }
  return (
    <table className="w-full border-collapse text-left text-sm">
      <thead>
        <tr className="border-b border-zinc-300 text-zinc-700">
          <th scope="col" className="py-2 pr-4 font-medium">
            Alias code
          </th>
          <th scope="col" className="py-2 pr-4 font-medium">
            Age
          </th>
          <th scope="col" className="py-2 pr-4 font-medium">
            Repair date
          </th>
        </tr>
      </thead>
      <tbody>
        {items.map((c) => (
          <tr key={c.id} className="border-b border-zinc-200">
            <td className="py-3 pr-4">
              <Link
                href={`/slp/children/${c.id}`}
                className="font-mono font-semibold text-teal-800 underline"
              >
                {c.alias_code}
              </Link>
            </td>
            <td className="py-3 pr-4 text-zinc-900">{c.age_years}</td>
            <td className="py-3 pr-4 text-zinc-900">{c.repair_date ?? "Not recorded"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
