import { colorConstraints, search } from "./placement";
import type { ColorPuzzle } from "./color-puzzles";
import { colorBit, colors, inferColors, knownColor, propagate, type Color } from "./color-solver";
import { clueLimits, type Difficulty } from "./puzzles";

export type ColorMove = { cell: number; mask: number };
export type ColorGame = {
  puzzle: ColorPuzzle;
  difficulty: Difficulty;
  domains: readonly number[];
  selected: Color;
  misses: number;
  mistake: number | null;
  hints: number;
  hint: ColorMove | null;
};

export function startColorGame(puzzle: ColorPuzzle, difficulty: Difficulty): ColorGame {
  return { puzzle, difficulty, domains: puzzle.initial, selected: 0, misses: 0, mistake: null, hints: 0, hint: null };
}

export function colorCleared(game: ColorGame): boolean {
  return game.domains.every((mask) => knownColor(mask) !== undefined);
}

function colorDeductions(game: ColorGame, hint = false): number[] {
  const { puzzle, domains, difficulty } = game;
  if (puzzle.rules) {
    const constraints = colorConstraints(puzzle);
    if (hint) {
      const local = [...domains];
      if (propagate(local, constraints) && local.some((mask, i) => mask !== domains[i])) return local;
    }
    const proof = search(domains, constraints, 512);
    if (proof.unique) return proof.models[0];
    // Extra player marks may change the branch order. The original
    // position was proved unique within the generation budget.
    const original = search(puzzle.initial, constraints, 512);
    return original.unique ? original.models[0] : [...domains];
  }
  return inferColors(puzzle.size, domains, puzzle.numbers, puzzle.lines, hint ? clueLimits[difficulty] : undefined, hint);
}

export function updateColors(game: ColorGame, domains: readonly number[]): ColorGame {
  return domains.some((mask, cell) => mask !== game.domains[cell])
    ? { ...game, domains, mistake: null, hint: null } : game;
}

function applyColorMove(game: ColorGame, { cell, mask }: ColorMove): ColorGame {
  const domains = [...game.domains];
  domains[cell] = mask;
  return updateColors(game, domains);
}

export function playColor(game: ColorGame, cell: number, cross: boolean): ColorGame {
  const mask = game.domains[cell];
  const color = knownColor(mask);
  if (color !== undefined) return cross ? game : { ...game, selected: color };
  if (colorCleared(game)) return game;
  const bit = colorBit(game.selected);
  if (cross && !(mask & bit)) return game;
  const allowed = colorDeductions(game)[cell];
  if (cross ? !(allowed & bit) : allowed === bit) {
    return applyColorMove(game, { cell, mask: cross ? mask & ~bit : bit });
  }
  return { ...game, misses: game.misses + 1, mistake: cell };
}

export function requestColorHint(game: ColorGame): ColorGame {
  if (colorCleared(game)) return game;
  const hints = game.hints + 1;
  if (game.hint) return { ...applyColorMove(game, game.hint), hints };
  const allowed = colorDeductions(game, true);
  const cell = allowed.findIndex((mask, index) => mask !== game.domains[index]);
  if (cell === -1) throw new Error("No move found on an unfinished color board");
  const proved = allowed[cell];
  const excluded = colors.find((color) => (game.domains[cell] & colorBit(color)) !== 0 && !(proved & colorBit(color)));
  if (excluded === undefined) throw new Error("Invalid color deduction");
  const mask = knownColor(proved) === undefined ? game.domains[cell] & ~colorBit(excluded) : proved;
  return { ...game, hints, mistake: null, hint: { cell, mask } };
}
