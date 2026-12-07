/** Shared Tailwind class strings. Plain module: usable from Server and Client Components. */

export const inputClass =
  "block w-full rounded-md border border-zinc-400 bg-white px-3 py-2 text-base text-zinc-900 " +
  "placeholder:text-zinc-500 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/40 " +
  "aria-[invalid=true]:border-red-700 disabled:bg-zinc-100 disabled:text-zinc-600";

export function buttonClass(variant: "primary" | "secondary" | "danger" = "primary") {
  const base =
    "inline-flex min-h-10 items-center justify-center rounded-md px-4 py-2 text-sm font-semibold " +
    "focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-60";
  const variants = {
    primary: "bg-teal-800 text-white hover:bg-teal-900 focus-visible:ring-teal-700",
    secondary:
      "border border-zinc-400 bg-white text-zinc-900 hover:bg-zinc-100 focus-visible:ring-teal-700",
    danger:
      "border border-red-700 bg-white text-red-800 hover:bg-red-50 focus-visible:ring-red-700",
  };
  return `${base} ${variants[variant]}`;
}
