import { allColors, colorBit, colors, inferColors, isUniqueColoring, knownColor, reduceLocalClues, type Color, type ColorCount, type ColorLine } from "./color-solver";
import { buildCore, expand, generator, simpleBoard, withLines } from "./color-generator";
import { overlapSeeds, startingPoints } from "./color-layouts";
import { lineCells, type LineMode } from "./line-clues";
import { clueLimits, difficulties, orientedLine, orientedSources, type Difficulty } from "./puzzles";
import { neighbors, type BoardSize } from "./solver";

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

function rate(puzzle: ColorPuzzle, requested: Difficulty) {
  const { initial, size, numbers, lines, count, solution } = puzzle;
  if (new Set(solution).size !== count || (lines.length && lines[0].mode === "longest" && lines.every(line => line.value === 1))) return;
  const visible = initial.filter((mask, i) => knownColor(mask) !== undefined || numbers[i] !== null).length;
  if (visible > size ** 2 / 2) return;

  const { domains, rounds } = exhaustSingles(puzzle);
  const unresolved = domains.filter(mask => knownColor(mask) === undefined).length;
  const rest = { ...puzzle, initial: domains };
  if (unresolved && !isUniqueColoring(size, domains, numbers, lines, solution)) return;
  const level = !unresolved || solveColors(rest, 2) ? 0 : solveColors(rest, 3) ? 1 : 2;
  if (level > difficulties.indexOf(requested)) return;
  // Lexicographic priority: required clue group, stalled cells, propagation
  // rounds, then fewer initially visible cells (including uncolored numbers).
  const score = ((level * 100 + unresolved) * 100 + rounds) * 100 - visible;
  return { puzzle, score, difficulty: difficulties[level] };
}

// Score the playable board after repeatedly applying every single clue,
// including line clues. Reward work remaining in several parts of the board.
function expandChallenge(core: ColorPuzzle, size: 6 | 7 | 8, mode: LineMode, pick: (limit: number) => number) {
  const random = () => pick(0x100000000) / 0x100000000;
  const seeds = shuffle([...overlapSeeds[size][core.count]], random);
  let best: ColorPuzzle | undefined;
  let bestScore = -1;
  for (const seed of seeds) {
    const palette = shuffle(colors.slice(0, core.count), random);
    const puzzle = withLines(expand(core, size, seed, palette), mode, pick(0x100000000));
    const { domains } = exhaustSingles(puzzle);
    const remaining = [0, 0, 0, 0];
    domains.forEach((mask, cell) => {
      if (knownColor(mask) !== undefined) return;
      const quadrant = Number(cell % size >= size / 2) + 2 * Number(Math.floor(cell / size) >= size / 2);
      remaining[quadrant]++;
    });
    const total = remaining.reduce((a, b) => a + b);
    // A single comparison can unlock a long chain. Sample one such move
    // and prefer boards that still need reasoning after that chain ends.
    const pair = inferColors(size, domains, puzzle.numbers, puzzle.lines, 2, true);
    const afterPair = exhaustSingles({ ...puzzle, initial: pair }).domains;
    const later = afterPair.filter(mask => knownColor(mask) === undefined).length;
    const score = total + 2 * Math.min(...remaining) + Math.min(later, size * 2);
    if (score > bestScore) {
      bestScore = score;
      best = puzzle;
    }
    if (total >= size * size * 0.5 && Math.min(...remaining) >= 3 && later >= size * 2) break;
  }
  return best!;
}

function generate(size: BoardSize, count: ColorCount, difficulty: Difficulty, mode: LineMode, colorless: boolean) {
  const pick = generator(Math.floor(Math.random() * 0x100000000));
  const seeds = startingPoints[count];
  let best: ReturnType<typeof rate>;
  // Large boards use independently solvable outer clues that cannot simplify the core.
  const small = size <= 5;
  const attempts = size === 5 ? 72 : 48;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const fresh = difficulty === "easy" || attempt % 3 === 0;
    const target = small && difficulty === "hard" && attempt >= 24 && attempt % 3 === 1 ? "normal" : difficulty;
    const pool = target === "easy" ? [] : seeds[target][Number(colorless)];
    const seed = fresh ? pick(0x100000000) : pool[pick(pool.length)];
    const core = buildCore(count, colorless, seed, fresh || (!small && attempt >= 40) ? undefined : pick);
    const board = size === 5 ? expand(core, size, pick(0x100000000)) : core;
    const candidate = rate(small ? withLines(board, mode, pick(0x100000000)) : board, difficulty);
    if (!candidate) continue;
    if (!best || candidate.score > best.score) best = candidate;
    if (best.difficulty === difficulty && attempt >= 8) break;
  }
  if (!best) {
    const board = simpleBoard(size === 5 ? 5 : 4, count, colorless, pick);
    return {
      puzzle: withLines(small ? board : expand(board, size, pick(0x100000000)), mode, pick(0x100000000)),
      difficulty: "easy" as const,
    };
  }
  if (size === 4 || size === 5) return best;
  if (best.difficulty !== "easy") {
    return { puzzle: expandChallenge(best.puzzle, size, mode, pick), difficulty: best.difficulty };
  }
  const board = expand(best.puzzle, size, pick(0x100000000));
  return { puzzle: withLines(board, mode, pick(0x100000000)), difficulty: best.difficulty };
}

export function chooseColorPuzzle(
  size: BoardSize, count: ColorCount, difficulty: Difficulty, mode: LineMode, colorless: boolean, mystery: boolean,
  previous?: ColorPuzzle,
): ColorPuzzle & { difficulty: Difficulty } {
  const { puzzle: base, difficulty: actual } = generate(size, count, difficulty, mode, colorless);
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
    ...base, solution, lines, difficulty: actual,
    initial: sources.map((cell, index) => base.initial[cell] === allColors(count) ? allColors(count) : colorBit(solution[index])),
    numbers: sources.map((cell) => base.numbers[cell]),
    mystery: sources.map((cell) => mystery && base.numbers[cell] === null && knownColor(base.initial[cell]) !== undefined),
  };
  return puzzle;
}
