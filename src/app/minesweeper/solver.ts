export const boardSizes = [4, 5, 6, 7, 8] as const;
export type BoardSize = (typeof boardSizes)[number];
type Cell = number | "mine" | "?";
export type VisibleCell = Cell | null;

export type Puzzle = {
  size: BoardSize;
  solution: readonly Cell[];
  initial: readonly VisibleCell[];
};

type Clue = { cells: number[] } & ({ mines: number } | { patterns: number[] });
export type Deductions = { safe: Set<number>; mines: Set<number> };

export function neighbors(size: BoardSize, cell: number): number[] {
  const row = Math.floor(cell / size);
  const col = cell % size;
  const cells: number[] = [];
  for (let y = Math.max(0, row - 1); y <= Math.min(size - 1, row + 1); y++) {
    for (let x = Math.max(0, col - 1); x <= Math.min(size - 1, col + 1); x++) {
      if (y !== row || x !== col) cells.push(y * size + x);
    }
  }
  return cells;
}

export function decodePuzzle(size: BoardSize, layout: string): Puzzle {
  if (layout.length !== size * size || /[^*.o?x]/.test(layout)) {
    throw new Error("Invalid Minesweeper puzzle layout");
  }
  const cells = [...layout];
  const solution: Cell[] = cells.map((cell, index) => {
    if (cell === "*") return "mine";
    if (cell === "?" || cell === "x") return "?";
    return neighbors(size, index).filter((other) => cells[other] === "*").length;
  });
  const initial = cells.map((cell, index) => cell === "o" || cell === "?" ? solution[index] : null);
  return { size, solution, initial };
}

export function revealSafeCells(
  puzzle: Puzzle,
  visible: readonly VisibleCell[],
  safeCells: Iterable<number>,
  { expandZeros = true } = {},
): VisibleCell[] {
  const next = [...visible];
  const pending = [...safeCells];
  for (let cell = pending.pop(); cell !== undefined; cell = pending.pop()) {
    if (next[cell] !== null) continue;
    const revealed = puzzle.solution[cell];
    if (revealed === "mine") throw new Error("Cannot reveal a mine as safe");
    next[cell] = revealed;
    if (expandZeros && revealed === 0) pending.push(...neighbors(puzzle.size, cell));
  }
  return next;
}

function recordForcedCells(clues: Clue[], result: Deductions) {
  if (clues.length === 1) {
    const clue = clues[0];
    if ("mines" in clue) {
      const { cells, mines } = clue;
      const target = mines === 0 ? result.safe : mines === cells.length ? result.mines : null;
      cells.forEach((cell) => target?.add(cell));
    } else {
      const { cells, patterns } = clue;
      const alwaysMine = patterns.reduce((mask, pattern) => mask & pattern);
      const canBeMine = patterns.reduce((mask, pattern) => mask | pattern);
      cells.forEach((cell, i) => {
        const bit = 1 << i;
        if (alwaysMine & bit) result.mines.add(cell);
        else if (!(canBeMine & bit)) result.safe.add(cell);
      });
    }
    return;
  }

  const byCell = new Map<number, { clue: number; bit: number }[]>();
  clues.forEach(({ cells }, clue) => {
    cells.forEach((cell, offset) => {
      const related = byCell.get(cell) ?? [];
      related.push({ clue, bit: 1 << offset });
      byCell.set(cell, related);
    });
  });
  const cells = [...byCell].sort((a, b) => b[1].length - a[1].length);
  const remaining = clues.map(({ cells }) => cells.length);
  const missing = clues.map((clue) => "mines" in clue ? clue.mines : 0);
  const assigned = clues.map(() => 0);
  const mined = clues.map(() => 0);
  const values = Array<number>(cells.length);

  function findModel(fixedIndex = -1, fixedValue = 0): boolean {
    function search(index: number): boolean {
      if (index === cells.length) return true;
      const [, related] = cells[index];
      for (let value = 0; value <= 1; value++) {
        if (index === fixedIndex && value !== fixedValue) continue;
        let possible = true;
        for (const { clue, bit } of related) {
          const constraint = clues[clue];
          if ("patterns" in constraint) {
            assigned[clue] |= bit;
            if (value) mined[clue] |= bit;
            if (!constraint.patterns.some((pattern) => (pattern & assigned[clue]) === mined[clue])) possible = false;
          } else {
            remaining[clue]--;
            missing[clue] -= value;
            if (missing[clue] < 0 || missing[clue] > remaining[clue]) possible = false;
          }
        }
        values[index] = value;
        const found = possible && search(index + 1);
        for (const { clue, bit } of related) {
          if ("patterns" in clues[clue]) {
            assigned[clue] &= ~bit;
            mined[clue] &= ~bit;
          } else {
            remaining[clue]++;
            missing[clue] += value;
          }
        }
        if (found) return true;
      }
      return false;
    }
    return search(0);
  }

  if (!findModel()) throw new Error("Inconsistent Minesweeper clues");
  const firstModel = [...values];
  const canChange = cells.map(() => false);
  // A cell is forced only if no assignment can give it the opposite value.
  cells.forEach(([cell], index) => {
    if (canChange[index] || result.safe.has(cell) || result.mines.has(cell)) return;
    const value = firstModel[index];
    if (findModel(index, 1 - value)) {
      values.forEach((other, i) => { if (other !== firstModel[i]) canChange[i] = true; });
    } else {
      (value === 0 ? result.safe : result.mines).add(cell);
    }
  });
}

function getClue(size: BoardSize, visible: readonly VisibleCell[], cell: number): Clue | null {
  const value = visible[cell];
  if (typeof value !== "number") return null;
  const adjacent = neighbors(size, cell);
  const cells = adjacent.filter((other) => visible[other] === null);
  if (cells.length === 0) return null;
  const mines = value - adjacent.filter((other) => visible[other] === "mine").length;
  return { cells, mines };
}

export function inferFromClue(size: BoardSize, visible: readonly VisibleCell[], cell: number): Deductions {
  const result: Deductions = { safe: new Set(), mines: new Set() };
  const clue = getClue(size, visible, cell);
  if (clue) recordForcedCells([clue], result);
  return result;
}

export function inferUniqueLine(size: BoardSize, visible: readonly VisibleCell[], line: LineClue): Deductions {
  const result: Deductions = { safe: new Set(), mines: new Set() };
  const clue = getLinePatterns(size, visible, line);
  if (clue && (line.mode === "blocks" || clue.patterns.length === 1)) {
    recordForcedCells([clue], result);
  } else if (line.mode === "longest") {
    const ends = longestRunEnds(lineCells(size, line), line.value, cell => visible[cell] === "mine" ? "mine" : undefined);
    for (const { cell } of ends) if (visible[cell] === null) result.safe.add(cell);
  }
  return result;
}

export function inferCells(
  size: BoardSize,
  visible: readonly VisibleCell[],
  maxClues?: 1 | 2 | 3,
  lineClues: readonly LineClue[] = [],
): Deductions {
  const clues: Clue[] = [];
  const byCell: number[][] = visible.map(() => []);
  function addClue(clue: Clue | null) {
    if (!clue) return;
    clue.cells.forEach((other) => byCell[other].push(clues.length));
    clues.push(clue);
  }
  visible.forEach((_, cell) => addClue(getClue(size, visible, cell)));
  lineClues.forEach((line) => addClue(getLinePatterns(size, visible, line)));

  const result: Deductions = { safe: new Set(), mines: new Set() };
  const links = clues.map(({ cells }) => [...new Set(cells.flatMap((cell) => byCell[cell]))]);
  // Disconnected clues share no unknowns, so combining them cannot force another cell.
  if (maxClues !== undefined) {
    clues.forEach((_, root) => {
      const seen = new Set<string>();
      function visit(group: number[]) {
        const key = group.join(",");
        if (seen.has(key)) return;
        seen.add(key);
        recordForcedCells(group.map((index) => clues[index]), result);
        if (group.length === maxClues) return;
        for (const index of group) {
          for (const other of links[index]) {
            if (other > root && !group.includes(other)) {
              visit([...group, other].sort((a, b) => a - b));
            }
          }
        }
      }
      visit([root]);
    });
  } else {
    const seen = new Set<number>();
    clues.forEach((_, root) => {
      if (seen.has(root)) return;
      const group = [root];
      seen.add(root);
      for (const index of group) {
        for (const other of links[index]) {
          if (!seen.has(other)) {
            seen.add(other);
            group.push(other);
          }
        }
      }
      recordForcedCells(group.map((index) => clues[index]), result);
    });
  }
  return result;
}
import { getLinePatterns, lineCells, longestRunEnds, type LineClue } from "./line-clues";

