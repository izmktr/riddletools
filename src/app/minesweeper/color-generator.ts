import { lineCells, lineClueCountRange, type LineMode } from "./line-clues";
import { colorLineValue, type ColorLine, allColors, colorBit, colors, sameColorCount, type Color, type ColorCount } from "./color-solver";
import { neighbors, type BoardSize } from "./solver";
import type { ColorPuzzle } from "./color-puzzles";

export function generator(seed: number) {
  let state = Math.imul(seed, 2654435761);
  return (limit: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor(state / 4294967296 * limit);
  };
}

export function buildCore(count: ColorCount, colorless: boolean, seed: number, mutate?: (limit: number) => number): ColorPuzzle {
  const pick = generator(seed);
  const cells = Array.from({ length: 16 }, (_, cell) => cell);
  const anchors: number[] = [];
  const budget = 4 + pick(5);
  while (anchors.length < budget) anchors.push(...cells.splice(pick(cells.length), 1));
  const spare = cells.splice(pick(cells.length), 1)[0];
  const initial = Array<number>(16).fill(allColors(count));
  const solution = Array<Color>(16);
  for (const cell of [...anchors, spare]) {
    solution[cell] = colors[pick(count)];
    if (!colorless || cell !== anchors[0]) initial[cell] = colorBit(solution[cell]);
  }
  // Extend each clue into its unassigned neighbors. Vary overlaps to require
  // combining several clues instead of always filling a solid rectangle.
  for (const cell of anchors) {
    for (const other of neighbors(4, cell)) {
      if (solution[other] === undefined || (cells.includes(other) && pick(3) === 0)) solution[other] = solution[cell];
    }
  }
  for (const cell of cells) {
    if (solution[cell] === undefined || pick(6) === 0) solution[cell] = colors[pick(count)];
  }
  if (mutate) {
    // Move the unnumbered given or change an overlap, then recompute the clues.
    const cell = cells[mutate(cells.length)];
    if (mutate(2)) {
      initial[spare] = allColors(count);
      initial[cell] = colorBit(solution[cell]);
    } else {
      solution[cell] = colors[(solution[cell] + 1 + mutate(count - 1)) % count];
    }
    solution[spare] = colors[mutate(count)];
    if (initial[spare] !== allColors(count)) initial[spare] = colorBit(solution[spare]);
  }
  const numbers = initial.map((_, cell) => anchors.includes(cell) ? sameColorCount(4, solution, cell) : null);
  return { size: 4, count, initial, solution, numbers, lines: [], mystery: initial.map(() => false) };
}

// If no sampled board was unique, cover the board from four numbered cells.
// Each one determines its still-unassigned neighbors, including any colorless
// number. The corner is reserved for an unnumbered given or a mystery.
export function simpleBoard(size: 4 | 5, count: ColorCount, colorless: boolean, pick: (limit: number) => number): ColorPuzzle {
  const positions = [1, size - 2];
  const anchors = positions.flatMap(row => positions.map(column => row * size + column));
  const initial = Array<number>(size ** 2).fill(allColors(count));
  const solution = Array<Color>(initial.length);
  const offset = pick(count);
  anchors.forEach((cell, i) => {
    solution[cell] = colors[(i + offset) % count];
    initial[cell] = colorBit(solution[cell]);
  });
  solution[0] = colors[pick(count)];
  initial[0] = colorBit(solution[0]);
  for (const cell of anchors) {
    for (const other of neighbors(size, cell)) solution[other] ??= solution[cell];
  }
  if (colorless) anchors.push(1);
  const numbers = initial.map((_, cell) => anchors.includes(cell) ? sameColorCount(size, solution, cell) : null);
  return { size, count, initial, solution, numbers, lines: [], mystery: initial.map(() => false) };
}

export function expand(core: ColorPuzzle, size: BoardSize, seed: number, palette?: readonly Color[]): ColorPuzzle {
  const pick = generator(seed);
  const { count } = core;
  const initial = Array<number>(size ** 2).fill(allColors(count));
  const solution = Array<Color>(initial.length);
  const clues = new Set<number>();
  const outside = new Set(initial.map((_, cell) => cell));
  // Keep an uncolored number away from the new border. Extra neighbors
  // could otherwise distinguish candidate center colors and change difficulty.
  const hidden = core.numbers.findIndex((value, i) => value !== null && core.initial[i] === allColors(count));
  const flipRows = size >= 6 && hidden >= 12;
  const flipColumns = size >= 6 && hidden % 4 === 3;
  core.initial.forEach((mask, index) => {
    const row = Math.floor(index / 4);
    const column = index % 4;
    const cell = (flipRows ? 3 - row : row) * size + (flipColumns ? 3 - column : column);
    initial[cell] = mask;
    solution[cell] = core.solution[index];
    outside.delete(cell);
    if (core.numbers[index] !== null) clues.add(cell);
  });

  // Cover the remaining area with a small set of numbered cells.
  const candidates = [...outside].filter(cell => size < 6 || cell % size >= 5 || Math.floor(cell / size) >= 5);
  const uncovered = new Set(outside);
  const extra: number[] = [];
  while (uncovered.size) {
    let best = -1;
    let anchor = 0;
    for (const cell of candidates) {
      if (clues.has(cell)) continue;
      const adjacent = neighbors(size, cell);
      const gain = [cell, ...adjacent].filter(other => uncovered.has(other)).length;
      if (!gain) continue;
      const score = gain + pick(palette ? 600 : 300) / 100 - adjacent.filter(other => !outside.has(other)).length;
      if (score > best) {
        best = score;
        anchor = cell;
      }
    }
    extra.push(anchor);
    clues.add(anchor);
    uncovered.delete(anchor);
    for (const cell of neighbors(size, anchor)) uncovered.delete(cell);
  }
  if (palette) {
    const additions = 1 + pick(5);
    for (let i = 0; i < additions; i++) {
      const cell = candidates[pick(candidates.length)];
      if (clues.has(cell)) continue;
      extra.push(cell);
      clues.add(cell);
    }
  }
  for (const cell of extra) {
    solution[cell] = (palette ?? colors)[pick(count)];
    initial[cell] = colorBit(solution[cell]);
  }
  // Split overlaps among adjacent clues. Giving every overlap to the first
  // clue would let one double-click start a chain that clears the whole rim.
  for (const cell of outside) {
    if (clues.has(cell)) continue;
    const adjacent = neighbors(size, cell);
    const covering = extra.filter(anchor => adjacent.includes(anchor));
    solution[cell] = solution[covering[palette ? pick(covering.length) : 0]];
  }
  const numbers = initial.map((_, cell) => clues.has(cell) ? sameColorCount(size, solution, cell) : null);
  return { size, count, initial, solution, numbers, lines: [], mystery: initial.map(() => false) };
}

export function withLines(puzzle: ColorPuzzle, mode: LineMode, seed: number): ColorPuzzle {
  if (mode === "none") return puzzle;
  const { size, solution } = puzzle;
  const pick = generator(seed);
  const start = size <= 5 ? 0 : 4;
  const lines: ColorLine[] = [];
  for (const axis of ["row", "column"] as const) {
    const available = Array.from({ length: size - start }, (_, i) => start + i);
    for (let i = 0; i < lineClueCountRange(size).min; i++) {
      const index = available.splice(pick(available.length), 1)[0];
      const sequence = lineCells(size, { axis, index }).map(cell => solution[cell]);
      const clue = mode === "count" ? { axis, index, mode, color: sequence[pick(size)] } : { axis, index, mode };
      lines.push({ ...clue, value: colorLineValue(clue, sequence) });
    }
  }
  // Avoid a set of all-1 longest clues. Only use outer lines on large boards.
  if (mode === "longest" && lines.every(line => line.value === 1)) {
    for (const line of lines) {
      for (let index = start; index < size; index++) {
        const sequence = lineCells(size, { ...line, index }).map(cell => solution[cell]);
        const value = colorLineValue(line, sequence);
        if (value > 1) {
          return { ...puzzle, lines: lines.map(item => item === line ? { ...line, index, value } : item) };
        }
      }
    }
  }
  return { ...puzzle, lines };
}
