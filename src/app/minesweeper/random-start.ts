import { chooseColorPuzzle, colorModes } from "./color-puzzles";
import { lineModes } from "./line-clues";
import { mineRuleNames, ruleNames, type Placement } from "./placement";
import { generateRuleBoard, type RuleBoard, type RuleRequest } from "./placement-generator";
import { choosePuzzle, difficulties, type Difficulty } from "./puzzles";
import type { GameSettings } from "./saved-game";

export const randomLevels = [1, 2, 3] as const;
export type RandomLevel = typeof randomLevels[number];
export const ruleRanges = { 1: [1, 2], 2: [3, 4], 3: [5, 7] } as const;
export type RandomRequest = Pick<GameSettings, "size" | "difficulty"> & { level: RandomLevel; previousLayout: string };
export type StartBoard = RuleBoard | (ReturnType<typeof choosePuzzle> & { difficulty: Difficulty });
export type RandomResult = { board: StartBoard; options: RuleRequest };

function pick<T>(values: readonly T[]): T {
  return values[Math.floor(Math.random() * values.length)];
}

export function randomOptions({ size, difficulty, level }: RandomRequest): RuleRequest {
  const [low, high] = ruleRanges[level];
  const total = low + Math.floor(Math.random() * (high - low + 1));
  // Mine has one placement slot, a line and mystery cells. Colors also
  // count the mode itself and have a placement slot for each active color.
  const count = pick(colorModes.filter(mode => total <= (mode === "mine" ? 3 : mode + 3)));
  const mine = count === "mine";
  const rules: Placement[] = Array(mine ? 1 : count).fill("none");
  const slots = ["line", "cells", ...rules.map((_, i) => i)] as const;
  const available = [...slots];
  const choices = (mine ? mineRuleNames : ruleNames).filter(r => r !== "none");
  const options: RuleRequest = { size, difficulty, count, rules, mode: "none", colorless: false, mystery: false };
  for (let i = mine ? 0 : 1; i < total; i++) {
    const slot = available.splice(Math.floor(Math.random() * available.length), 1)[0];
    if (slot === "line") options.mode = pick(lineModes.filter(m => m !== "none"));
    else if (slot === "cells") {
      options.mystery = mine;
      options.colorless = !mine;
    } else {
      rules[slot] = choices.splice(Math.floor(Math.random() * choices.length), 1)[0];
    }
  }
  return options;
}

export function generateRandomBoard(request: RandomRequest): RandomResult | null {
  const { difficulty, size, previousLayout } = request;
  let best: RandomResult | null = null;
  const deadline = Date.now() + 3000;
  for (let attempt = 0; attempt < 12 && Date.now() < deadline; attempt++) {
    const options = randomOptions(request);
    const { count, rules, colorless, mystery, mode } = options;
    let board: StartBoard | null;
    if (rules.some(r => r !== "none")) {
      board = generateRuleBoard(options, 16, Math.min(deadline, Date.now() + 350));
    } else if (count === "mine") {
      board = { ...choosePuzzle(size, difficulty, previousLayout, { mysteryCells: mystery, lineMode: mode }), difficulty };
    } else {
      board = chooseColorPuzzle(size, count, difficulty, mode, colorless, false);
    }
    if (!board) continue;
    if (board.difficulty === difficulty) return { board, options };
    if (!best || difficulties.indexOf(board.difficulty) > difficulties.indexOf(best.board.difficulty)) best = { board, options };
  }
  return best;
}
