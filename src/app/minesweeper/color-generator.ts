import { allColors, colorBit, colorLineValue, colors, knownColor, sameColorCount, type Color, type ColorCount, type ColorLine } from "./color-solver";
import { lineCells, lineClueCountRange, type LineMode } from "./line-clues";
import { neighbors, type BoardSize } from "./solver";
import type { ColorPuzzle } from "./color-puzzles";

export type PickIndex = (limit: number) => number;

export function generator(seed: number): PickIndex {
  let state = Math.imul(seed, 2654435761);
  return limit => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor(state / 4294967296 * limit);
  };
}

export type BoardOptions = { size: BoardSize; count: ColorCount; mode: LineMode; colorless: boolean };
type Mark = "blank" | "given" | "number" | "colorless";
export type Draft = {
  solution: Color[];
  marks: Mark[];
  lines: ColorLine[];
};

export function materialize({ size, count }: BoardOptions, draft: Draft): ColorPuzzle {
  const { marks, solution } = draft;
  const initial = marks.map((mark, cell) => mark === "blank" || mark === "colorless" ? allColors(count) : colorBit(solution[cell]));
  const numbers = marks.map((mark, cell) => mark === "number" || mark === "colorless" ? sameColorCount(size, solution, cell) : null);
  const lines = draft.lines.map(line => ({
    ...line, value: colorLineValue(line, lineCells(size, line).map(cell => solution[cell])),
  }));
  return { size, count, solution: [...solution], initial, numbers, lines, mystery: marks.map(() => false) };
}

export function asDraft(board: ColorPuzzle): Draft {
  const marks = board.initial.map((mask, i): Mark => {
    if (knownColor(mask) === undefined) return board.numbers[i] === null ? "blank" : "colorless";
    return board.numbers[i] === null ? "given" : "number";
  });
  return { solution: [...board.solution], marks, lines: [...board.lines] };
}

function sample<T>(items: T[], pick: PickIndex) {
  return items.splice(pick(items.length), 1)[0];
}

export function startDraft(options: BoardOptions, pick: PickIndex, simple = false): Draft {
  const { size, count, colorless, mode } = options;
  const cells = Array.from({ length: size * size }, (_, i) => i);
  const marks: Mark[] = cells.map(() => "blank");
  const solution = Array<Color>(cells.length);
  const lines: ColorLine[] = [];
  const anchors: number[] = [];
  const uncovered = new Set(cells);
  const palette = colors.slice(0, count);
  const main = palette[pick(count)];

  if (mode !== "none") {
    const { min, max } = lineClueCountRange(size);
    for (const axis of ["row", "column"] as const) {
      const indices = Array.from({ length: size }, (_, i) => i);
      const amount = simple ? Math.min(size - 2, max) : min + pick(max - min + 1);
      for (let i = 0; i < amount; i++) {
        const index = simple ? i : sample(indices, pick);
        const color = simple ? main : palette[pick(count)];
        const line = mode === "count" ? { axis, index, mode, color, value: 0 } : { axis, index, mode, value: 0 };
        lines.push(line);
        for (const cell of lineCells(size, line)) {
          uncovered.delete(cell);
          if (solution[cell] === undefined || pick(2)) solution[cell] = color;
        }
      }
    }
  }

  if (simple && lines.length) {
    // One crossing identifies the color of both lines. Those lines in
    // turn intersect every other line, leaving only the givens uncovered.
    const others = palette.filter(c => c !== main);
    [...uncovered].forEach((cell, k) => {
      marks[cell] = "given";
      solution[cell] = others[k % others.length];
    });
    const row = lines.find(line => line.axis === "row")!;
    const column = lines.find(line => line.axis === "column")!;
    marks[row.index * size + column.index] = "given";
    if (colorless) marks[size - 1] = "colorless";
    return { solution, marks, lines };
  }

  // Spread numbered clues over the entire grid before filling any overlaps.
  const adjacent = cells.map(cell => neighbors(size, cell));
  const target = simple ? 0 : Math.floor(cells.length * (mode === "none" ? 0.29 : 0.21));
  while (uncovered.size || anchors.length < target) {
    let best = -1;
    let next = -1;
    for (const cell of cells) {
      if (marks[cell] !== "blank") continue;
      const gain = [cell, ...adjacent[cell]].filter(i => uncovered.has(i)).length;
      if (!gain && uncovered.size) continue;
      const score = gain + pick(simple ? 100 : 550) / 100;
      if (score > best) { best = score; next = cell; }
    }
    anchors.push(next);
    marks[next] = "number";
    for (const i of [next, ...adjacent[next]]) uncovered.delete(i);
  }
  const spare = sample(cells.filter(i => marks[i] === "blank"), pick);
  marks[spare] = "given";
  const unused = [...palette];
  for (const i of [...anchors, spare]) {
    solution[i] = unused.length ? sample(unused, pick) : solution[i] ?? palette[pick(count)];
  }
  for (const i of cells) {
    if (marks[i] !== "blank") continue;
    const near = anchors.filter(a => adjacent[i].includes(a));
    if (solution[i] === undefined || (near.length && !pick(3))) solution[i] = solution[near[simple ? 0 : pick(near.length)]];
  }
  if (colorless) {
    const cell = simple ? sample(cells.filter(i => marks[i] === "blank"), pick) : sample(anchors, pick);
    marks[cell] = "colorless";
  }
  return { solution, marks, lines };
}

export function mutate(draft: Draft, { size, count }: BoardOptions, pick: PickIndex, stuck: number[] = []): Draft {
  const solution = [...draft.solution];
  const marks = [...draft.marks];
  const lines = [...draft.lines];
  const blanks = marks.flatMap((m, i) => m === "blank" ? [i] : []);
  const numbered = marks.flatMap((m, i) => m === "number" ? [i] : []);
  const cell = stuck.length ? stuck[pick(stuck.length)] : pick(marks.length);
  const move = pick(14);
  if (stuck.length && move < 5 && marks[cell] === "blank" && blanks.length > Math.ceil(marks.length / 2)) {
    marks[cell] = "number";
  } else if (move >= 10 && move < 12) {
    // Swap two complete rows or columns, including any attached line clues.
    const axis = move === 10 ? "row" : "column";
    const a = pick(size);
    const b = (a + 1 + pick(size - 1)) % size;
    const first = lineCells(size, { axis, index: a });
    const second = lineCells(size, { axis, index: b });
    first.forEach((i, offset) => {
      const j = second[offset];
      [solution[i], solution[j]] = [solution[j], solution[i]];
      [marks[i], marks[j]] = [marks[j], marks[i]];
    });
    lines.forEach((line, i) => {
      if (line.axis !== axis) return;
      if (line.index === a || line.index === b) lines[i] = { ...line, index: line.index === a ? b : a };
    });
  } else if (move === 12) {
    const given = marks.flatMap((m, i) => m === "given" ? [i] : []);
    if (!given.length) return draft;
    const from = sample(given, pick);
    const to = sample(blanks, pick);
    marks[from] = "blank";
    marks[to] = "given";
    solution[from] = colors[pick(count)];
  } else if (move < 4 && numbered.length) {
    const from = sample(numbered, pick);
    const to = marks[cell] === "blank" ? cell : sample(blanks, pick);
    marks[from] = "blank";
    marks[to] = "number";
    if (pick(2)) solution[from] = solution[to];
  } else if (lines.length && move === 4) {
    const index = pick(lines.length);
    const line = lines[index];
    const free = Array.from({ length: size }, (_, i) => i).filter(i => !lines.some(l => l.axis === line.axis && l.index === i));
    lines[index] = { ...line, index: sample(free, pick) };
  } else if (move === 5 && numbered.length) {
    const given = marks.flatMap((m, i) => m === "given" ? [i] : []);
    if (given.length > 1 && pick(2)) marks[sample(given, pick)] = "number";
    else marks[sample(numbered, pick)] = "given";
  } else {
    const near = neighbors(size, cell).filter(i => marks[i] === "number" && solution[i] !== solution[cell]);
    solution[cell] = near.length && pick(2) ? solution[sample(near, pick)] : colors[(solution[cell] + 1 + pick(count - 1)) % count];
  }
  return { solution, marks, lines };
}

export function readDraft(encoded: string, mode: LineMode): Draft {
  const [grid, positions = ""] = encoded.split(" ");
  const values = Array.from(grid, symbol => "0123abcdABCDwxyz".indexOf(symbol));
  const solution = values.map(v => colors[v % 4]);
  const marks = values.map(v => (["blank", "given", "number", "colorless"] as const)[v >> 2]);
  const lines: ColorLine[] = [];
  if (mode !== "none") {
    for (const [, axis, index, color] of positions.matchAll(/([rc])(\d)(\d)?/g)) {
      const line = { axis: axis === "r" ? "row" : "column", index: Number(index), value: 0 } as const;
      lines.push(mode === "count" ? { ...line, mode, color: colors[Number(color)] } : { ...line, mode });
    }
  }
  return { solution, marks, lines };
}
