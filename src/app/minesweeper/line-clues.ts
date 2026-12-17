import type { BoardSize, Puzzle, VisibleCell } from "./solver";

export const lineClueLabels = {
  none: "なし",
  count: "数",
  blocks: "ブロック",
  longest: "最大長",
};

export type LineMode = keyof typeof lineClueLabels;
export const lineModes = ["none", "count", "blocks", "longest"] as const;
export type LineClue = {
  axis: "row" | "column";
  index: number;
  mode: Exclude<LineMode, "none">;
  value: number;
};

export function lineClueCountRange(size: BoardSize) {
  const half = Math.floor(size / 2);
  return { min: half - 1, max: half + 1 + (size % 2) };
}

export function lineCells(size: BoardSize, { axis, index }: Pick<LineClue, "axis" | "index">): number[] {
  return Array.from({ length: size }, (_, offset) => axis === "row" ? index * size + offset : offset * size + index);
}

// Scan only the confirmed cells from before the click. Two runs may
// contribute different exclusions to the same intervening cell.
export function longestRunEnds<T>(cells: number[], length: number, known: (cell: number) => T | undefined) {
  const ends: { cell: number; value: T }[] = [];
  for (let start = 0; start < cells.length;) {
    const value = known(cells[start]);
    let end = start + 1;
    if (value !== undefined) {
      while (end < cells.length && known(cells[end]) === value) end++;
      if (end - start === length) {
        if (start > 0) ends.push({ cell: cells[start - 1], value });
        if (end < cells.length) ends.push({ cell: cells[end], value });
      }
    }
    start = end;
  }
  return ends;
}

function lineValue(size: BoardSize, mask: number, mode: LineClue["mode"]): number {
  let mines = 0;
  let blocks = 0;
  let longest = 0;
  let run = 0;
  for (let offset = 0; offset < size; offset++) {
    if (mask & (1 << offset)) {
      mines++;
      if (run === 0) blocks++;
      longest = Math.max(longest, ++run);
    } else {
      run = 0;
    }
  }
  return mode === "count" ? mines : mode === "blocks" ? blocks : longest;
}

export function makeLineClue(puzzle: Puzzle, mode: LineClue["mode"], axis: LineClue["axis"], index: number): LineClue {
  if (!Number.isInteger(index) || index < 0 || index >= puzzle.size) {
    throw new Error("Invalid Minesweeper line index");
  }
  const mask = lineCells(puzzle.size, { axis, index }).reduce(
    (bits, cell, offset) => puzzle.solution[cell] === "mine" ? bits | (1 << offset) : bits,
    0,
  );
  return { axis, index, mode, value: lineValue(puzzle.size, mask, mode) };
}

export function getLinePatterns(size: BoardSize, visible: readonly VisibleCell[], clue: LineClue) {
  const cells: number[] = [];
  const offsets: number[] = [];
  let knownMines = 0;
  lineCells(size, clue).forEach((cell, offset) => {
    if (visible[cell] === null) {
      cells.push(cell);
      offsets.push(offset);
    } else if (visible[cell] === "mine") {
      knownMines |= 1 << offset;
    }
  });
  if (cells.length === 0) return null;

  const patterns: number[] = [];
  for (let mask = 0; mask < (1 << cells.length); mask++) {
    const fullMask = offsets.reduce((full, offset, i) => mask & (1 << i) ? full | (1 << offset) : full, knownMines);
    if (lineValue(size, fullMask, clue.mode) === clue.value) patterns.push(mask);
  }
  if (patterns.length === 0) throw new Error("Inconsistent Minesweeper line clue");
  return { cells, patterns };
}
