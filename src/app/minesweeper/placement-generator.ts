import { materialize, startDraft } from "./color-generator";
import { lineImpact, type ColorPuzzle } from "./color-puzzles";
import { allColors, colorBit, knownColor, propagate, type Color, type ColorCount } from "./color-solver";
import { lineClueCountRange, makeLineClue, type LineClue, type LineMode } from "./line-clues";
import { colorConstraints, mineProblem, nextColorIndex, placementConstraints, search, type Placement } from "./placement";
import { difficulties, type Difficulty } from "./puzzles";
import { decodePuzzle, type BoardSize, type VisibleCell } from "./solver";

export type RuleRequest = {
  size: BoardSize; count: ColorCount | "mine"; rules: Placement[]; difficulty: Difficulty;
  mode: LineMode; colorless: boolean; mystery: boolean;
};
export type RuleMine = {
  rule: Placement; layout: string; lineClues: LineClue[]; difficulty: Difficulty;
  puzzle: ReturnType<typeof decodePuzzle>; orientation: { rotations: number; flip: boolean };
};
export type RuleBoard = RuleMine | (ColorPuzzle & { difficulty: Difficulty });

const pick = (max: number) => Math.floor(Math.random() * max);
const choose = <T,>(items: T[]) => items[pick(items.length)];
const level = (depth: number) => difficulties[Math.min(depth, 2)];

function answer({ size, count, rules }: RuleRequest) {
  const n = count === "mine" ? 2 : count;
  const targets = rules.map(rule => rule === "equal" ? Math.max(1, Math.floor(size / n) + pick(3) - 1) : 2 + pick(3));
  if (rules.length === n && rules.every(rule => rule === "equal")) {
    targets.fill(1);
    for (let i = n; i < size; i++) targets[pick(n)]++;
  }
  const constraints = placementConstraints(size, rules, targets);
  const free = rules.flatMap((rule, i) => rule === "none" ? [i] : []);
  const horizontal = rules.indexOf("horizontal");
  const partner = nextColorIndex(horizontal, n);
  const main = horizontal >= 0 && free.includes(partner) ? partner : free.length ? choose(free) : undefined;
  const initial = Array.from({ length: size * size }, () =>
    main !== undefined && Math.random() < 0.42 ? 1 << main : allColors(n));
  if (main !== undefined && free.length === n - 1 && free.length >= 2 && Math.random() < 0.7) {
    const restricted = rules.findIndex(rule => rule !== "none");
    const positions = initial.map((_, i) => i);
    // Use a few islands of the extra colors and a two-color background.
    // This keeps exclusions useful even with four colors.
    const background = (1 << main) | (1 << restricted);
    initial.fill(background);
    for (const c of free) if (c !== main) {
      for (let k = 0; k <= Math.floor(size / 5); k++) initial[positions.splice(pick(positions.length), 1)[0]] = 1 << c;
    }
  }
  const result = search(initial, constraints, 240, true);
  const solution = result.models[0]?.map(mask => knownColor(mask)!);
  return solution && new Set(solution).size === n ? solution : undefined;
}

export function checkColors(puzzle: ColorPuzzle) {
  const constraints = colorConstraints(puzzle);
  const masks = puzzle.solution.map(colorBit);
  if (!propagate(masks, constraints)) return;
  const proof = search(puzzle.initial, constraints, 512);
  if (proof.unique) return level(proof.depth);
}

export function ruleMoves(size: BoardSize, visible: readonly VisibleCell[], lines: LineClue[], rule: Placement, initial: readonly VisibleCell[]) {
  const proof = checkMines(size, visible, lines, rule);
  const result = proof.unique ? proof : checkMines(size, initial, lines, rule);
  const safe = new Set<number>();
  const mines = new Set<number>();
  if (result.unique) visible.forEach((v, i) => {
    if (v === null) (result.models[0][i] === 1 ? mines : safe).add(i);
  });
  return { safe, mines };
}

export function checkMines(size: BoardSize, visible: readonly VisibleCell[], lines: LineClue[], rule: Placement) {
  const { domains, constraints } = mineProblem(size, visible, lines, rule);
  return search(domains, constraints, 512);
}

function colorCandidate(request: RuleRequest, count: ColorCount, solution: Color[]) {
  const { size, mode, rules, colorless, difficulty } = request;
  const options = { size, count, mode, colorless };
  const draft = startDraft(options, pick);
  draft.solution = solution;
  const cells = solution.map((_, i) => i);
  const limit = cells.length / 2;
  // Prefer numbers on the dominant color so their neighborhoods cover
  // large areas. Leave rarer colors for the placement clues to resolve.
  const frequency = solution.map(c => solution.filter(other => c === other).length);
  for (const i of cells) {
    if (draft.marks[i] === "number" && frequency[i] < cells.length / count) draft.marks[i] = "blank";
  }
  for (;;) {
    const puzzle = { ...materialize(options, draft), rules };
    const proof = search(puzzle.initial, colorConstraints(puzzle), 256);
    const blank = cells.filter(i => draft.marks[i] === "blank");
    if (blank.length < limit) return;
    if (proof.unique && difficulties.indexOf(level(proof.depth)) <= difficulties.indexOf(difficulty)) {
      const ambiguous = (board: ColorPuzzle) => search(board.initial, colorConstraints(board), 256).models.length > 1;
      if (!ambiguous({ ...puzzle, rules: [] })) {
        // A numbered cell can reveal too much. Try retaining just its
        // color, especially next to a forbidden three-in-a-row.
        const indices = cells.filter(i => draft.marks[i] === "number");
        for (let k = 0; k < 8 && indices.length; k++) {
          const i = indices.splice(pick(indices.length), 1)[0];
          const numbers = puzzle.numbers.map((n, j) => i === j ? null : n);
          const less = { ...puzzle, numbers };
          if (!ambiguous({ ...less, rules: [] })) continue;
          const actual = checkColors(less);
          if (!actual || difficulties.indexOf(actual) > difficulties.indexOf(difficulty)) continue;
          puzzle.numbers = numbers;
          proof.depth = difficulties.indexOf(actual);
          break;
        }
        if (!ambiguous({ ...puzzle, rules: [] })) return;
      }
      if (puzzle.lines.length) {
        if (mode === "longest" && puzzle.lines.every(line => line.value === 1)) return;
        if (!lineImpact(puzzle)) return;
      }
      return { ...puzzle, difficulty: level(proof.depth) };
    }
    // Add a clue that separates a competing coloring from the intended one.
    const alternatives = blank.filter(i => proof.models.some(m => m[i] !== colorBit(solution[i])));
    const unresolved = [...puzzle.initial];
    propagate(unresolved, colorConstraints(puzzle));
    const candidates = blank.filter(i => knownColor(unresolved[i]) === undefined);
    if (!candidates.length) return;
    const pool = alternatives.length ? alternatives : candidates;
    const sorted = pool.map(i => ({ i, score: frequency[i] * Math.random() })).sort((a,b) => b.score - a.score);
    draft.marks[sorted[0].i] = "number";
  }
}

function mineCandidate({ size, mode, rules: [rule], mystery, difficulty }: RuleRequest, solution: Color[]): RuleMine | undefined {
  const cells: string[] = solution.map((c) => c === 0 ? "*" : mystery ? "x" : ".");
  const safe = solution.flatMap((c, i) => c === 0 ? [] : [i]);
  const lineClues: LineClue[] = [];
  if (mode !== "none") {
    const puzzle = decodePuzzle(size, cells.join(""));
    const { min, max } = lineClueCountRange(size);
    for (const axis of ["row", "column"] as const) {
      const indices = Array.from({ length: size }, (_, i) => i);
      const amount = min + pick(max - min + 1);
      for (let i = 0; i < amount; i++) lineClues.push(makeLineClue(puzzle, mode, axis, indices.splice(pick(indices.length), 1)[0]));
    }
    if (mode === "longest" && lineClues.every(line => line.value === 1)) return;
  }
  for (let i = 0; i < Math.min(safe.length, size * size / 2); i++) {
    const available = safe.filter(j => cells[j] !== "o");
    const layout = cells.join("");
    const puzzle = decodePuzzle(size, layout);
    const proof = checkMines(size, puzzle.initial, lineClues, rule);
    if (proof.unique && difficulties.indexOf(level(proof.depth)) <= difficulties.indexOf(difficulty)) {
      if (checkMines(size, puzzle.initial, lineClues, "none").models.length < 2) return;
      if (lineClues.length) for (const axis of ["row", "column"]) {
        if (checkMines(size, puzzle.initial, lineClues.filter(l => l.axis === axis), rule).models.length < 2) return;
      }
      return { rule, layout, puzzle, lineClues, difficulty: level(proof.depth), orientation: { rotations: 0, flip: false } };
    }
    const alternatives = available.filter(j => proof.models.some(m => m[j] === 1));
    cells[choose(alternatives.length ? alternatives : available)] = "o";
  }
}

export function generateRuleBoard(request: RuleRequest, attempts = 96): RuleBoard | null {
  let best: RuleBoard | null = null;
  if (request.count === "mine" && request.rules.includes("horizontal")) return null;
  let bestScore = -Infinity;
  let sparse = false;
  const deadline = Date.now() + 1800;
  for (let i = 0; i < attempts && Date.now() < deadline; i++) {
    const solution = answer(request);
    if (!solution) continue;
    const board = request.count === "mine" ? mineCandidate(request, solution) : colorCandidate(request, request.count, solution);
    if (!board) continue;
    const blanks = "layout" in board ? board.puzzle.initial.filter(v => v === null).length
      : board.initial.filter((m, i) => knownColor(m) === undefined && board.numbers[i] === null).length;
    // Prefer a substantial loop or several horizontal deductions. Keep
    // smaller valid configurations as a fallback for tight combinations.
    const shortfall = request.rules.reduce((sum, rule, color) => {
      if (rule !== "horizontal" && rule !== "loop") return sum;
      return sum + Math.max(0, request.size - solution.filter(c => c === color).length);
    }, 0);
    const score = difficulties.indexOf(board.difficulty) * 200 + blanks - 3 * shortfall;
    if (score > bestScore) {
      best = board;
      bestScore = score;
      sparse = shortfall > 0;
    }
    if (best?.difficulty === request.difficulty && i >= (sparse ? 20 : 4)) break;
  }
  return best;
}
