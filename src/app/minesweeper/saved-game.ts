import { randomLevels, type RandomLevel } from "./random-start";
import { validRules, mineRuleNames, type Placement } from "./placement";
import { checkColors, checkMines, ruleMoves, type RuleMine } from "./placement-generator";
import { makeLineClue, lineCells, lineClueCountRange, lineModes, type LineMode } from "./line-clues";
import { clueLimits, difficulties, restorePuzzle, type choosePuzzle, type Difficulty } from "./puzzles";
import { decodePuzzle, boardSizes, inferCells, type BoardSize, type VisibleCell } from "./solver";
import { colorModes, matchesColorDifficulty, type ColorMode, type ColorPuzzle } from "./color-puzzles";
import type { ColorGame } from "./color-game";
import { allColors, colorBit, colorCounts, colorLineValue, colors, inferColors, sameColorCount, type Color, type ColorLine } from "./color-solver";

export type Mode = "open" | "flag";
export type Move = { cell: number; mode: Mode };
export type GameSettings = {
  size: BoardSize;
  difficulty: Difficulty;
  mysteryCells: boolean;
  lineMode: LineMode;
  hideCompletedClues: boolean;
  blankMysteryCells: boolean;
  colorMode: ColorMode;
  colorless: boolean;
  randomLevel?: RandomLevel;
  mineRule: Placement;
  colorRules: Placement[];
};
export type Game = ReturnType<typeof choosePuzzle> & {
  difficulty: Difficulty;
  rule?: Placement;
  visible: readonly VisibleCell[];
  misses: number;
  mistake: Move | null;
  hints: number;
  hint: Move | null;
};

type Session = { settings: GameSettings; game: Game; mode: Mode; colorGame: ColorGame | null };
type LoadResult =
  | { status: "saved"; session: Session; legacyCookie?: string }
  | { status: "unavailable"; session?: Session }
  | { status: "empty" | "invalid" };

export const gameStorageKey = "riddletools_minesweeper";
export const gameCookieName = gameStorageKey;
const cookiePath = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/minesweeper`;
const version = 1;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOneOf<T>(value: unknown, choices: readonly T[]): value is T {
  return choices.some((choice) => value === choice);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isMode(value: unknown): value is Mode {
  return value === "open" || value === "flag";
}

function readMove(value: unknown, visible: readonly VisibleCell[]): Move | null | undefined {
  if (value === null) return null;
  if (!isRecord(value) || !isCount(value.cell) || visible[value.cell] !== null || !isMode(value.mode)) return;
  return { cell: value.cell, mode: value.mode };
}

function readColorGame(value: unknown): ColorGame | null | undefined {
  if (value === undefined || value === null) return null;
  if (!isRecord(value) || !isOneOf(value.difficulty, difficulties) || !isOneOf(value.selected, colors)
    || !isCount(value.misses) || !isCount(value.hints) || !isRecord(value.puzzle)) return;
  const { size, count, solution, initial, numbers, lines } = value.puzzle;
  if (!isOneOf(size, boardSizes) || !isOneOf(count, colorCounts) || value.selected >= count) return;
  const length = size ** 2;
  if (typeof solution !== "string" || solution.length !== length || typeof initial !== "string" || initial.length !== length
    || typeof numbers !== "string" || numbers.length !== length || typeof value.domains !== "string" || value.domains.length !== length
    || !Array.isArray(lines)) return;
  const solved = [...solution].map(Number).filter((color): color is Color => isOneOf(color, colors) && color < count);
  if (solved.length !== length || /[^0-3]/.test(solution)) return;
  const starts = [...initial].map((mask) => Number.parseInt(mask, 16));
  const domains = [...value.domains].map((mask) => Number.parseInt(mask, 16));
  const marks = [...numbers].map((mark) => /^\d$/.test(mark) ? Number(mark) : null);
  const hidden = [...numbers].map((mark) => mark === "?");
  if (/[^0-8.?]/.test(numbers) || solved.some((color, cell) => {
    const bit = colorBit(color);
    return (starts[cell] !== bit && starts[cell] !== allColors(count))
      || (domains[cell] & bit) === 0 || (domains[cell] & starts[cell]) !== domains[cell]
      || (marks[cell] !== null && marks[cell] !== sameColorCount(size, solved, cell));
  })) return;
  const clues: ColorLine[] = [];
  for (const entry of lines) {
    if (!isRecord(entry) || (entry.axis !== "row" && entry.axis !== "column") || !isCount(entry.index) || entry.index >= size
      || !isCount(entry.value) || entry.value > size) return;
    const { axis, index, mode } = entry;
    const clue = mode === "count" && isOneOf(entry.color, colors) && entry.color < count
      ? { axis, index, mode, color: entry.color, value: entry.value } as const
      : mode === "blocks" || mode === "longest" ? { axis, index, mode, value: entry.value } as const : null;
    if (!clue || clue.mode !== (clues[0]?.mode ?? clue.mode) || clues.some((other) => other.axis === axis && other.index === index)
      || colorLineValue(clue, lineCells(size, clue).map((cell) => solved[cell])) !== clue.value) return;
    clues.push(clue);
  }
  const { min, max } = lineClueCountRange(size);
  if (clues.length && (["row", "column"].some((axis) => {
    const amount = clues.filter((clue) => clue.axis === axis).length;
    return amount < min || amount > max;
  }))) return;
  const puzzle: ColorPuzzle = { size, count, solution: solved, initial: starts, numbers: marks, mystery: hidden, lines: clues };
  const rules = value.puzzle.rules;
  if (rules !== undefined) {
    if (!validRules(rules, count) || !rules.some(r => r !== "none")) return;
    puzzle.rules = rules;
    if (checkColors(puzzle) !== value.difficulty) return;
  } else if (!matchesColorDifficulty(puzzle, value.difficulty)) return;
  const mistake = value.mistake;
  if (mistake !== null && (!isCount(mistake) || mistake >= length)) return;
  const game: ColorGame = { puzzle, difficulty: value.difficulty, selected: value.selected, domains, misses: value.misses, hints: value.hints, mistake, hint: null };
  if (value.hint !== null) {
    if (!isRecord(value.hint) || !isCount(value.hint.cell) || value.hint.cell >= length || !isCount(value.hint.mask)) return;
    const { cell, mask } = value.hint;
    if (mask === domains[cell] || (mask & domains[cell]) !== mask) return;
    const proved = puzzle.rules ? colorBit(solved[cell]) : inferColors(size, domains, marks, clues, clueLimits[value.difficulty])[cell];
    if ((proved & mask) !== proved) return;
    game.hint = { cell, mask };
  }
  return game;
}

function restoreRuleMine(size: BoardSize, layout: string, difficulty: Difficulty, rule: unknown, stored: unknown, mode: GameSettings["lineMode"]): RuleMine | undefined {
  if (!isOneOf(rule, mineRuleNames) || rule === "none" || layout.length !== size ** 2 || /[^*.ox]/.test(layout)
    || !Array.isArray(stored) || stored.length > size * 2) return;
  const puzzle = decodePuzzle(size, layout);
  const lineClues: RuleMine["lineClues"] = [];
  for (const line of stored) {
    if (!isRecord(line) || (line.axis !== "row" && line.axis !== "column") || mode === "none"
      || !isCount(line.index) || line.index >= size || lineClues.some(l => l.axis === line.axis && l.index === line.index)) return;
    lineClues.push(makeLineClue(puzzle, mode, line.axis, line.index));
  }
  const proof = checkMines(size, puzzle.initial, lineClues, rule);
  if (!proof.unique || difficulties[Math.min(2, proof.depth)] !== difficulty
    || proof.models[0].some((mask, i) => (mask === 1) !== (layout[i] === "*"))) return;
  return { layout, difficulty, rule, puzzle, lineClues, orientation: { rotations: 0, flip: false } };
}

function decodeSession(value: unknown): Session | null {
  if (!isRecord(value) || value.version !== version || !isMode(value.mode)) return null;
  const { settings, game } = value;
  if (!isRecord(settings) || !isOneOf(settings.size, boardSizes) || !isOneOf(settings.difficulty, difficulties)
    || !isOneOf(settings.lineMode, lineModes) || typeof settings.mysteryCells !== "boolean") return null;
  const { hideCompletedClues, blankMysteryCells, colorMode, colorless } = settings;
  if ((hideCompletedClues !== undefined && typeof hideCompletedClues !== "boolean")
    || (blankMysteryCells !== undefined && typeof blankMysteryCells !== "boolean")
    || (colorMode !== undefined && !isOneOf(colorMode, colorModes))
    || (colorless !== undefined && typeof colorless !== "boolean")) return null;
  if (!isRecord(game) || !isOneOf(game.size, boardSizes) || !isOneOf(game.difficulty, difficulties)
    || !isOneOf(game.lineMode, lineModes) || typeof game.layout !== "string"
    || !isCount(game.rotations) || game.rotations > 3 || typeof game.flip !== "boolean"
    || !isCount(game.hints) || !isCount(game.misses) || typeof game.progress !== "string"
    || game.progress.length !== game.size ** 2 || /[^.*o]/.test(game.progress)) return null;

  const mineRule = settings.mineRule ?? "none";
  const colorRules = settings.colorRules ?? Array(4).fill("none");
  if (!isOneOf(mineRule, mineRuleNames) || !validRules(colorRules, 4)) return null;
  const board: (ReturnType<typeof restorePuzzle> & { rule?: Placement }) | null | undefined = game.rule !== undefined
    ? restoreRuleMine(game.size, game.layout, game.difficulty, game.rule, game.lines, game.lineMode)
    : restorePuzzle(game.size, game.difficulty, game.layout, game.lineMode, {
    rotations: game.rotations,
    flip: game.flip,
  });
  if (!board) return null;

  const visible: VisibleCell[] = [];
  for (const [index, mark] of [...game.progress].entries()) {
    const cell = board.puzzle.solution[index];
    if (mark === "*") {
      if (cell !== "mine") return null;
      visible.push(cell);
    } else if (mark === "o") {
      if (cell === "mine") return null;
      visible.push(cell);
    } else {
      if (board.puzzle.initial[index] !== null) return null;
      visible.push(null);
    }
  }
  const hint = readMove(game.hint, visible);
  const mistake = readMove(game.mistake, visible);
  if (hint === undefined || mistake === undefined) return null;
  if (hint) {
    const { safe, mines } = board.rule ? ruleMoves(board.puzzle.size, visible, board.lineClues, board.rule, board.puzzle.initial) : inferCells(board.puzzle.size, visible, clueLimits[game.difficulty], board.lineClues);
    if (!(hint.mode === "open" ? safe : mines).has(hint.cell)) return null;
  }

  const colorGame = readColorGame(value.colorGame);
  if (colorGame === undefined) return null;
  return {
    settings: {
      mineRule, colorRules,
      randomLevel: isOneOf(settings.randomLevel, randomLevels) ? settings.randomLevel : 1,
      size: settings.size,
      difficulty: settings.difficulty,
      mysteryCells: settings.mysteryCells,
      lineMode: settings.lineMode,
      hideCompletedClues: hideCompletedClues ?? false,
      blankMysteryCells: blankMysteryCells ?? false,
      colorMode: colorMode ?? "mine",
      colorless: colorless ?? false,
    },
    game: { ...board, difficulty: game.difficulty, visible, misses: game.misses, hints: game.hints, hint, mistake },
    mode: value.mode,
    colorGame,
  };
}

function readCookie(): string | undefined {
  const prefix = `${gameCookieName}=`;
  return document.cookie.split(";").map((part) => part.trimStart())
    .find((part) => part.startsWith(prefix))?.slice(prefix.length);
}

function parseSession(raw: string, encoded = false): Session | null {
  try {
    return decodeSession(JSON.parse(encoded ? decodeURIComponent(raw) : raw));
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof URIError) return null;
    throw error;
  }
}

export function loadGame(): LoadResult {
  let local: string | null = null;
  let unavailable = false;
  try {
    local = window.localStorage.getItem(gameStorageKey);
  } catch {
    // Do not overwrite an existing save if we could not inspect it.
    unavailable = true;
  }
  if (local !== null) {
    const session = parseSession(local);
    if (session) return { status: "saved", session };
  }

  let legacy: string | undefined;
  try {
    legacy = readCookie();
  } catch {
    // Blocking cookies alone does not prevent localStorage saves.
  }
  const session = legacy === undefined ? null : parseSession(legacy, true);
  if (unavailable) return { status: "unavailable", session: session ?? undefined };
  if (session) return { status: "saved", session, legacyCookie: legacy };
  return { status: local === null && legacy === undefined ? "empty" : "invalid" };
}

export function saveGame({ settings, game, mode, colorGame }: Session, legacyCookie?: string): boolean {
  const payload = {
    version,
    settings,
    mode,
    colorGame: colorGame && {
      ...colorGame,
      domains: colorGame.domains.map((mask) => mask.toString(16)).join(""),
      puzzle: {
        size: colorGame.puzzle.size,
        count: colorGame.puzzle.count,
        rules: colorGame.puzzle.rules,
        solution: colorGame.puzzle.solution.join(""),
        initial: colorGame.puzzle.initial.map((mask) => mask.toString(16)).join(""),
        numbers: colorGame.puzzle.numbers.map((value, cell) => colorGame.puzzle.mystery[cell] ? "?" : value ?? ".").join(""),
        lines: colorGame.puzzle.lines,
      },
    },
    game: {
      size: game.puzzle.size,
      layout: game.layout,
      rule: game.rule,
      lines: game.rule ? game.lineClues.map(({ axis, index }) => ({ axis, index })) : undefined,
      difficulty: game.difficulty,
      lineMode: game.lineClues[0]?.mode ?? "none",
      ...game.orientation,
      progress: game.visible.map((cell) => cell === null ? "." : cell === "mine" ? "*" : "o").join(""),
      misses: game.misses,
      mistake: game.mistake,
      hints: game.hints,
      hint: game.hint,
    },
  };
  const value = JSON.stringify(payload);
  try {
    window.localStorage.setItem(gameStorageKey, value);
    if (window.localStorage.getItem(gameStorageKey) !== value) return false;
  } catch {
    // Storage can be disabled or over quota. Retry on the next change.
    return false;
  }
  if (legacyCookie !== undefined) {
    try {
      // A different tab may have updated the cookie since we read it.
      if (readCookie() === legacyCookie) {
        document.cookie = `${gameCookieName}=; Path=${cookiePath}; Max-Age=0; SameSite=Lax`;
      }
    } catch {
      // Cookie cleanup is optional once the new save is verified.
    }
  }
  return true;
}
