import { allColors, colorBit, colorLineValue, colors, inferColors, sameColorCount, type Color, type ColorCount, type ColorLine } from "./color-solver";
import { getColorExpansion } from "./color-layouts";
import { lineCells, lineClueCountRange, type LineMode } from "./line-clues";
import { clueLimits, orientedLine, orientedSources, type Difficulty } from "./puzzles";
import type { BoardSize } from "./solver";

export const colorModes = ["mine", 2, 3, 4] as const;
export type ColorMode = (typeof colorModes)[number];
export const colorModeLabels = { mine: "マイン", 2: "2色", 3: "3色", 4: "4色" };

export type ColorPuzzle = {
  size: BoardSize;
  count: ColorCount;
  solution: readonly Color[];
  initial: readonly number[];
  numbers: readonly (number | null)[];
  mystery: readonly boolean[];
  lines: readonly ColorLine[];
};

function shuffle<T>(items: T[], random: () => number): T[] {
  for (let index = items.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [items[index], items[other]] = [items[other], items[index]];
  }
  return items;
}

export function solveColors(puzzle: ColorPuzzle, limit?: 2 | 3): boolean {
  let domains = puzzle.initial;
  while (domains.some((mask, index) => mask !== colorBit(puzzle.solution[index]))) {
    const next = inferColors(puzzle.size, domains, puzzle.numbers, puzzle.lines, limit);
    if (next.every((mask, index) => mask === domains[index])) return false;
    domains = next;
  }
  return true;
}

export function matchesColorDifficulty(puzzle: ColorPuzzle, difficulty: Difficulty): boolean {
  if (new Set(puzzle.solution).size !== puzzle.count
    || (puzzle.lines[0]?.mode === "longest" && !puzzle.lines.some((clue) => clue.value !== 1))) return false;
  const lower = difficulty === "hard" ? 3 : 2;
  return (difficulty === "easy" || !solveColors(puzzle, lower)) && solveColors(puzzle, clueLimits[difficulty]);
}

function addMysteries(puzzle: ColorPuzzle, difficulty: Difficulty, order: readonly number[]): ColorPuzzle {
  const numbers = [...puzzle.numbers];
  const mystery = [...puzzle.mystery];
  for (const cell of order) {
    if (numbers[cell] === null || (puzzle.initial[cell] & (puzzle.initial[cell] - 1)) !== 0) continue;
    const value = numbers[cell];
    numbers[cell] = null;
    if (solveColors({ ...puzzle, numbers }, clueLimits[difficulty])) mystery[cell] = true;
    else numbers[cell] = value;
  }
  return { ...puzzle, numbers, mystery };
}

export function chooseColorPuzzle(
  size: BoardSize, count: ColorCount, difficulty: Difficulty, mode: LineMode, colorless: boolean, mystery: boolean,
  previous?: ColorPuzzle,
): ColorPuzzle {
  const base = paddedColorPuzzle(size, count, difficulty, mode, colorless, mystery);
  const sources = orientedSources(size, { rotations: Math.floor(Math.random() * 4), flip: Math.random() < 0.5 });
  const palette = shuffle(colors.slice(0, count), Math.random);
  if (previous?.size === size && sources.every((cell, index) => palette[base.solution[cell]] === previous.solution[index])) {
    [palette[0], palette[1]] = [palette[1], palette[0]];
  }
  const solution = sources.map((cell) => palette[base.solution[cell]]);
  const lines = base.lines.map((clue) => {
    const line = { ...clue, ...orientedLine(size, sources, clue) };
    return line.mode === "count" ? { ...line, color: palette[line.color] } : line;
  });
  const puzzle = {
    ...base, solution, lines,
    initial: sources.map((cell, index) => base.initial[cell] === allColors(count) ? allColors(count) : colorBit(solution[index])),
    numbers: sources.map((cell) => base.numbers[cell]),
    mystery: sources.map((cell) => base.mystery[cell]),
  };
  return mystery ? addMysteries(puzzle, difficulty, shuffle(sources, Math.random)) : puzzle;
}

function paddedColorPuzzle(
  size: BoardSize, count: ColorCount, difficulty: Difficulty, mode: LineMode, colorless: boolean, mystery: boolean,
): ColorPuzzle {
  const { layout: [layout, given, marks, positions], seed, paddingStyle } = getColorExpansion(size, count, difficulty, colorless, mode);
  let state = seed;
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  const palette = shuffle(colors.slice(0, count), random);
  const offsetRow = Math.floor(random() * (size - 3));
  const offsetColumn = Math.floor(random() * (size - 3));
  const transform = Math.floor(random() * 8);
  function position(row: number, column: number) {
    if (transform & 1) [row, column] = [column, row];
    if (transform & 2) row = 3 - row;
    if (transform & 4) column = 3 - column;
    return (row + offsetRow) * size + column + offsetColumn;
  }
  const solution = Array.from({ length: size ** 2 }, () => palette[Math.floor(random() * count)]);
  const initial = solution.map(colorBit);
  const clues = Array<string>(solution.length).fill(".");
  [...layout].forEach((digit, cell) => {
    const target = position(Math.floor(cell / 4), cell % 4);
    solution[target] = palette[Number(digit)];
    initial[target] = given[cell] === "o" ? colorBit(solution[target]) : allColors(count);
    clues[target] = marks[cell];
  });
  if (paddingStyle !== 0) {
    const outside = (row: number, column: number) => row < offsetRow || row >= offsetRow + 4
      || column < offsetColumn || column >= offsetColumn + 4;
    solution.forEach((_, cell) => {
      const row = Math.floor(cell / size);
      const column = cell % size;
      if (!outside(row, column)) return;
      const projectedRow = Math.min(offsetRow + 3, Math.max(offsetRow, row));
      const projectedColumn = Math.min(offsetColumn + 3, Math.max(offsetColumn, column));
      const extension = solution[projectedRow * size + projectedColumn];
      const distance = Math.abs(row - projectedRow) + Math.abs(column - projectedColumn);
      const color = paddingStyle === 1 ? (extension + distance) % count : (extension + 1) % count;
      solution[cell] = colors[color];
      initial[cell] = colorBit(solution[cell]);
    });
  }
  const numbers = clues.map((mark, cell) => mark === "." || (mark === "+" && mystery) ? null : sameColorCount(size, solution, cell));
  const lines: ColorLine[] = [];
  function addLine(axis: ColorLine["axis"], index: number, color: Color) {
    if (mode === "none") return;
    const clue = mode === "count" ? { axis, index, mode, color } : { axis, index, mode };
    lines.push({ ...clue, value: colorLineValue(clue, lineCells(size, clue).map((cell) => solution[cell])) });
  }
  for (const match of positions.matchAll(/([rc])(\d)(\d)?/g)) {
    const [, axis, digit, color] = match;
    const index = Number(digit);
    const start = axis === "r" ? position(index, 0) : position(0, index);
    const next = axis === "r" ? position(index, 1) : position(1, index);
    const row = Math.floor(start / size);
    if (row === Math.floor(next / size)) addLine("row", row, palette[Number(color ?? 0)]);
    else addLine("column", start % size, palette[Number(color ?? 0)]);
  }
  if (mode !== "none") {
    const { min } = lineClueCountRange(size);
    for (const axis of ["row", "column"] as const) {
      const current = lines.filter((clue) => clue.axis === axis).length;
      const candidates = shuffle(Array.from({ length: size }, (_, index) => index), random)
        .filter((index) => !lines.some((line) => line.axis === axis && line.index === index))
        .sort((a, b) => Number(lineCells(size, { axis, index: a }).some((cell) => initial[cell] === allColors(count)))
          - Number(lineCells(size, { axis, index: b }).some((cell) => initial[cell] === allColors(count))));
      for (const index of candidates.slice(0, Math.max(0, min - current))) addLine(axis, index, palette[0]);
    }
  }
  return { size, count, solution, initial, numbers, lines, mystery: clues.map((mark) => mystery && mark === "+") };
}
