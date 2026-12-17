import type { LineClue } from "./line-clues";

export function LineClueValue({ mode, axis, value }: Omit<LineClue, "index">) {
  const path = mode === "blocks" ? "M7 3H2V21H7 M17 3H22V21H17"
    : axis === "row" ? "M3 4V20 M21 4V20" : "M4 3H20 M4 21H20";

  return (
    <span className="pointer-events-none relative inline-grid size-6 max-w-full place-items-center align-middle text-sm font-bold leading-none tabular-nums">
      {value}
      {mode !== "count" && (
        <svg aria-hidden="true" className="absolute inset-0 size-full" viewBox="0 0 24 24">
          <path d={path} fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      )}
    </span>
  );
}
