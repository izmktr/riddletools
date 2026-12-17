import { colorConstraints, placementConstraints, search, type Placement } from "./placement";
import { startingBoards } from "./color-layouts";
import { allColors, alternateCells, colorBit, colors, inferColors, isUniqueColoring, knownColor, reduceLocalClues, type Color, type ColorCount, type ColorLine } from "./color-solver";
import { asDraft, generator, materialize, mutate, readDraft, startDraft, type BoardOptions, type Draft } from "./color-generator";
import { lineCells, type LineMode } from "./line-clues";
import { clueLimits, difficulties, orientedLine, orientedSources, type Difficulty } from "./puzzles";
import { neighbors, type BoardSize } from "./solver";

export const colorModes = ["mine", 2, 3, 4] as const;
export type ColorMode = (typeof colorModes)[number];
export const colorModeLabels = { mine: "マイン", 2: "2色", 3: "3色", 4: "4色" };

export type ColorPuzzle = {
  rules?: Placement[];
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
  if (puzzle.rules) {
    const proof = search(puzzle.initial, colorConstraints(puzzle), 512);
    return proof.unique && (limit === undefined || proof.depth <= limit - 2)
      && proof.models[0].every((mask, i) => mask === colorBit(puzzle.solution[i]));
  }
  const { size, numbers, lines } = puzzle;
  let domains = limit && lines.length ? reduceLocalClues(size, puzzle.initial, numbers, limit) : puzzle.initial;
  const covered = new Set(lines.flatMap((line) => lineCells(size, line)));
  if (domains.some((mask, cell) => knownColor(mask) === undefined && !covered.has(cell)
    && numbers[cell] === null && neighbors(size, cell).every((other) => numbers[other] === null))) return false;

  while (domains.some((mask, index) => mask !== colorBit(puzzle.solution[index]))) {
    const local = inferColors(size, domains, numbers, lines, 1);
    if (local.some((mask, index) => mask !== domains[index])) {
      domains = local;
      continue;
    }
    if (limit === undefined) return isUniqueColoring(size, domains, numbers, lines, puzzle.solution);
    // Exhaust cheaper pairs before enumerating triples on large boards.
    const pair = inferColors(size, domains, numbers, lines, 2, true);
    const next = limit === 3 && pair.every((mask, i) => mask === domains[i])
      ? inferColors(size, domains, numbers, lines, 3, true) : pair;
    if (next.every((mask, index) => mask === domains[index])) return false;
    domains = next;
  }
  return true;
}

export function matchesColorDifficulty(puzzle: ColorPuzzle, difficulty: Difficulty): boolean {
  if (new Set(puzzle.solution).size !== puzzle.count
    || (puzzle.lines[0]?.mode === "longest" && !puzzle.lines.some((clue) => clue.value !== 1))) return false;
  const lower = difficulty === "hard" ? 3 : 2;
  return solveColors(puzzle, clueLimits[difficulty]) && (difficulty === "easy" || !solveColors(puzzle, lower));
}

function exhaustSingles({ size, initial, numbers, lines }: ColorPuzzle) {
  let domains = initial;
  let rounds = 0;
  while (true) {
    const next = inferColors(size, domains, numbers, lines, 1);
    if (next.every((mask, i) => mask === domains[i])) break;
    domains = next;
    rounds++;
  }
  return { domains, rounds };
}

export function lineImpact(board: ColorPuzzle) {
  const { size, initial, numbers, lines, solution } = board;
  const extra = board.rules ? placementConstraints(size, board.rules) : [];
  const target = Math.ceil(size ** 2 / 5);
  const affected = alternateCells(size, initial, numbers, [], solution, Math.max(size, target), extra);
  if (affected.size < Math.max(size, target) || new Set([...affected].map(i => i % size)).size < 3
    || new Set([...affected].map(i => Math.floor(i / size))).size < 3) return 0;
  for (const axis of ["row", "column"] as const) {
    if (!alternateCells(size, initial, numbers, lines.filter(l => l.axis === axis), solution, 1, extra).size) return 0;
  }
  return affected.size;
}

function assess(puzzle: ColorPuzzle, requested: Difficulty) {
  const { initial, size, numbers, lines, count, solution } = puzzle;
  if (initial.filter((mask, i) => knownColor(mask) === undefined && numbers[i] === null).length < initial.length / 2) {
    return { stuck: [] };
  }
  const { domains, rounds } = exhaustSingles(puzzle);
  const remaining = [0, 0, 0, 0];
  const unknown = (masks: readonly number[]) => masks.flatMap((mask, i) => knownColor(mask) === undefined ? [i] : []);
  const stalled = unknown(domains);
  for (const cell of stalled) remaining[Number(cell % size >= size / 2) + 2 * Number(Math.floor(cell / size) >= size / 2)]++;
  if (requested === "hard" && size === 8 && (Math.min(...remaining) < 3 || stalled.length < 28)) {
    return { stuck: stalled };
  }
  let current = domains;
  let level = 0;
  let comparisons = 0;
  let stuck = stalled;
  while (stuck.length) {
    const pair = inferColors(size, current, numbers, lines, 2, true);
    if (pair.every((mask, i) => mask === current[i])) {
      if (requested === "easy" || stuck.length > 18) return { stuck };
      level = 1;
      const triple = inferColors(size, current, numbers, lines, 3, true);
      if (triple.every((mask, i) => mask === current[i])) {
        if (requested !== "hard" || !isUniqueColoring(size, current, numbers, lines, solution)) return { stuck };
        level = 2;
        break;
      }
      current = triple;
    } else current = pair;
    comparisons++;
    current = exhaustSingles({ ...puzzle, initial: current }).domains;
    stuck = unknown(current);
  }
  if (new Set(solution).size !== count || (lines[0]?.mode === "longest" && lines.every(l => l.value === 1))
    || (lines.length && !lineImpact(puzzle))) return { stuck: [] };
  const score = level * 10000 + stalled.length * 4 + Math.min(...remaining) * 8 + comparisons * 3 + rounds + unknown(initial).length;
  return { puzzle, score, difficulty: difficulties[level], stuck: [] };
}

// Compare which cells share a color, independent of the palette names.
// Take the closest rotation/reflection so that flipping a familiar board
// cannot earn a novelty bonus.
export function boardDistance(size: BoardSize, a: Draft, b: Draft) {
  let closest = Infinity;
  for (let turn = 0; turn < 8; turn++) {
    const source = orientedSources(size, { rotations: turn % 4, flip: turn >= 4 });
    let marks = 0;
    let pairs = 0;
    for (let i = 0; i < source.length; i++) {
      if (a.marks[i] !== b.marks[source[i]]) marks++;
      for (let j = 0; j < i; j++) {
        if ((a.solution[i] === a.solution[j]) !== (b.solution[source[i]] === b.solution[source[j]])) pairs++;
      }
    }
    closest = Math.min(closest, marks + 2 * pairs / source.length);
  }
  return closest;
}

function generate(options: BoardOptions, difficulty: Difficulty, previous: ColorPuzzle | undefined, iterations: number) {
  const pick = generator(Math.floor(Math.random() * 0x100000000));
  const { size, mode, count, colorless } = options;
  const compatible = previous && previous.size === size && previous.count === count && (previous.lines[0]?.mode ?? "none") === mode
    && previous.numbers.some((n, i) => n !== null && knownColor(previous.initial[i]) === undefined) === colorless;
  const key = [size, count, mode, Number(colorless), difficulty].join("-");
  const starts = startingBoards[key] ?? [];
  const prior = compatible ? asDraft(previous) : undefined;
  const seed = starts.length ? readDraft(starts[pick(starts.length)], mode) : undefined;
  let parent: Draft | undefined;
  let best: { puzzle: ColorPuzzle; difficulty: Difficulty; score: number } | undefined;
  let stuck: number[] = [];
  for (let i = 0; i < iterations; i++) {
    // Alternate walks from the previous game, the best candidate and a
    // fresh set of clues. Failed edits can be repaired at the stalled cells.
    if (i % 16 === 0) {
      if (i === 0) parent = seed;
      else if (i % 48 === 16) parent = prior;
      else if (i % 48 === 32 && best) parent = asDraft(best.puzzle);
      else parent = undefined;
      stuck = [];
    }
    const draft: Draft = !parent ? startDraft(options, pick) : i === 0 ? parent : mutate(parent, options, pick, stuck);
    const candidate = assess(materialize(options, draft), difficulty);
    if (candidate.puzzle) {
      const distance = prior ? boardDistance(size, draft, prior) : 0;
      const novelty = prior && !distance ? -1000 : distance * 4;
      const score = candidate.score + novelty + pick(10) - (i === 0 ? 100 : 0);
      if (!best || score > best.score) best = { ...candidate, score };
      parent = draft;
      stuck = [];
    } else if (!parent || !stuck.length || candidate.stuck.length < stuck.length) {
      parent = draft;
      stuck = candidate.stuck;
    } else if (best) {
      parent = asDraft(best.puzzle);
      stuck = [];
    }
  }
  return best ?? { puzzle: materialize(options, startDraft(options, pick, true)), difficulty: "easy" as const };
}

export function chooseColorPuzzle(
  size: BoardSize, count: ColorCount, difficulty: Difficulty, mode: LineMode, colorless: boolean, mystery: boolean,
  previous?: ColorPuzzle, iterations = 18,
): ColorPuzzle & { difficulty: Difficulty } {
  const { puzzle: base, difficulty: actual } = generate({ size, count, mode, colorless }, difficulty, previous, iterations);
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
  function hasMystery(cell: number) {
    return mystery && base.numbers[cell] === null && knownColor(base.initial[cell]) !== undefined;
  }
  const puzzle = {
    ...base, solution, lines, difficulty: actual,
    initial: sources.map((cell, index) => base.initial[cell] === allColors(count) ? allColors(count) : colorBit(solution[index])),
    numbers: sources.map((cell) => base.numbers[cell]),
    mystery: sources.map(hasMystery),
  };
  // The witness search has a node budget and visits cells in board order.
  // Keep the verified orientation if the transformed one runs out of budget.
  if (lines.length && !lineImpact(puzzle)) {
    return { ...base, difficulty: actual, mystery: base.initial.map((_, i) => hasMystery(i)) };
  }
  return puzzle;
}
