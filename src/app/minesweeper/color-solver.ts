import { lineCells, type LineClue } from "./line-clues";
import { neighbors, type BoardSize } from "./solver";

export const colorCounts = [2, 3, 4] as const;
export type ColorCount = (typeof colorCounts)[number];
export const colors = [0, 1, 2, 3] as const;
export type Color = (typeof colors)[number];
export type ColorLine = Pick<LineClue, "axis" | "index" | "value"> & (
  { mode: "count"; color: Color } | { mode: "blocks" | "longest" }
);

export const colorBit = (color: Color) => 1 << color;
export const allColors = (count: ColorCount) => (1 << count) - 1;
export const knownColor = (mask: number): Color | undefined => colors.find((color) => colorBit(color) === mask);

export function sameColorCount(size: BoardSize, solution: readonly Color[], cell: number): number {
  return neighbors(size, cell).filter((other) => solution[cell] === solution[other]).length;
}

export function colorLineValue(line: Omit<Extract<ColorLine, { mode: "count" }>, "value"> | Omit<Extract<ColorLine, { mode: "blocks" | "longest" }>, "value">, sequence: readonly Color[]): number {
  if (line.mode === "count") return sequence.filter((color) => color === line.color).length;
  let blocks = 0;
  let longest = 0;
  let run = 0;
  sequence.forEach((color, index) => {
    if (color !== sequence[index - 1]) {
      blocks++;
      run = 0;
    }
    longest = Math.max(longest, ++run);
  });
  return line.mode === "blocks" ? blocks : longest;
}

export type Constraint = {
  cells: number[];
  narrow: (masks: readonly number[]) => number[];
};

function countSupport(masks: readonly number[], bit: number, target: number): number[] | null {
  let min = 0;
  let max = 0;
  for (const mask of masks) {
    if (mask === bit) min++;
    if (mask & bit) max++;
  }
  if (target < min || target > max) return null;
  if (target === min) return masks.map((mask) => mask === bit ? bit : mask & ~bit);
  if (target === max) return masks.map((mask) => (mask & bit) || mask);
  return [...masks];
}

export function numberConstraint(size: BoardSize, cell: number, value: number): Constraint {
  return {
    cells: [cell, ...neighbors(size, cell)],
    narrow: ([center, ...adjacent]) => {
      const support = Array<number>(adjacent.length + 1).fill(0);
      for (const color of colors) {
        const bit = colorBit(color);
        if (!(center & bit)) continue;
        const allowed = countSupport(adjacent, bit, value);
        if (allowed) {
          support[0] |= bit;
          allowed.forEach((mask, index) => { support[index + 1] |= mask; });
        }
      }
      return support;
    },
  };
}

export function lineConstraint(size: BoardSize, line: ColorLine): Constraint {
  const cells = lineCells(size, line);
  return {
    cells,
    narrow(masks) {
      if (line.mode === "count") return countSupport(masks, colorBit(line.color), line.value) ?? masks.map(() => 0);
      const support = masks.map(() => 0);
      // Prefixes with the same last color and run statistics have the same
      // completions. Record support only on paths that can reach the target.
      const memo = new Map<number, boolean>();
      function visit(index: number, previous: number, run: number, value: number): boolean {
        if (index === cells.length) return value === line.value;
        const key = ((index * 5 + previous) * 9 + run) * 9 + value;
        const cached = memo.get(key);
        if (cached !== undefined) return cached;
        let possible = false;
        for (const color of colors) {
          const bit = colorBit(color);
          if (!(masks[index] & bit)) continue;
          const nextRun = line.mode === "blocks" ? 0 : color === previous ? run + 1 : 1;
          const next = line.mode === "blocks" ? value + Number(color !== previous) : Math.max(value, nextRun);
          if (next > line.value || !visit(index + 1, color, nextRun, next)) continue;
          possible = true;
          support[index] |= bit;
        }
        memo.set(key, possible);
        return possible;
      }
      visit(0, colors.length, 0, 0);
      return support;
    },
  };
}

export function propagate(domains: number[], constraints: readonly Constraint[]): boolean {
  let changed: boolean;
  do {
    changed = false;
    for (const { cells, narrow } of constraints) {
      const allowed = narrow(cells.map((cell) => domains[cell]));
      for (let index = 0; index < cells.length; index++) {
        const cell = cells[index];
        if (!allowed[index]) return false;
        if (domains[cell] !== allowed[index]) {
          domains[cell] = allowed[index];
          changed = true;
        }
      }
    }
  } while (changed);
  return true;
}

export function findModel(cells: readonly number[], constraints: readonly Constraint[], domains: number[], preferred?: readonly Color[], budget?: { nodes: number }): number[] | undefined {
  if (budget && --budget.nodes < 0) return;
  if (!propagate(domains, constraints)) return;
  let cell: number | undefined;
  let smallest = Infinity;
  for (const index of cells) {
    const mask = domains[index];
    if ((mask & (mask - 1)) === 0) continue;
    const count = colors.filter((color) => mask & colorBit(color)).length;
    if (count >= smallest) continue;
    cell = index;
    smallest = count;
    if (count === 2) break;
  }
  if (cell === undefined) return domains;
  const index = cell;
  const mask = domains[index];
  function tryColor(bit: number) {
    if (!(mask & bit)) return;
    const next = [...domains];
    next[index] = bit;
    return findModel(cells, constraints, next, preferred, budget);
  }
  const first = preferred ? colorBit(preferred[cell]) : 0;
  if (first) {
    const found = tryColor(first);
    if (found) return found;
  }
  for (const color of colors) {
    const bit = colorBit(color);
    if (bit === first) continue;
    const found = tryColor(bit);
    if (found) return found;
  }
}

// Generation only. A witness proves that a cell can change when some clues
// are omitted. A search cut short never counts as evidence of uniqueness.
export function alternateCells(
  size: BoardSize, initial: readonly number[], numbers: readonly (number | null)[],
  lines: readonly ColorLine[], solution: readonly Color[], minimum: number, extra: readonly Constraint[] = [],
) {
  const constraints = [...clueGroups(size, initial, numbers, lines)].flat().concat(extra);
  const domains = [...initial];
  const found = new Set<number>();
  if (!propagate(domains, constraints)) return found;
  const cells = domains.flatMap((mask, i) => knownColor(mask) === undefined ? [i] : []);
  for (const cell of cells) {
    if (found.has(cell)) continue;
    const trial = [...domains];
    trial[cell] &= ~colorBit(solution[cell]);
    const alternative = findModel(cells, constraints, trial, solution, { nodes: 96 });
    if (!alternative) continue;
    for (const i of cells) if (alternative[i] !== colorBit(solution[i])) found.add(i);
    if (found.size >= minimum && (minimum === 1 || (new Set([...found].map(i => i % size)).size >= 3
      && new Set([...found].map(i => Math.floor(i / size))).size >= 3))) break;
  }
  return found;
}

function deduceGroup(initial: readonly number[], constraints: readonly Constraint[], result: number[]) {
  // Each projection is exact for one clue; combinations may need a search to rule out a color.
  if (constraints.length === 1) {
    const { cells, narrow } = constraints[0];
    narrow(cells.map((cell) => initial[cell])).forEach((mask, index) => { result[cells[index]] &= mask; });
    return;
  }
  const cells = [...new Set(constraints.flatMap((clue) => clue.cells))];
  const domains = [...initial];
  if (!propagate(domains, constraints)) throw new Error("Inconsistent color clues");
  for (const cell of cells) result[cell] &= domains[cell];
  if (cells.every((cell) => knownColor(domains[cell]) !== undefined)) return;
  if (constraints.length === 2) {
    // With at most one shared unknown, propagation is exact. For a line
    // crossing a number, branch only on the overlap, not the whole line.
    const shared = constraints[0].cells.filter(i => constraints[1].cells.includes(i) && knownColor(domains[i]) === undefined);
    if (shared.length <= 1) return;
    if (shared.length <= 3) {
      const support = domains.map(() => 0);
      function visit(index: number) {
        if (index === shared.length - 1) {
          const trial = [...domains];
          if (propagate(trial, constraints)) for (const i of cells) support[i] |= trial[i];
          return;
        }
        const cell = shared[index];
        const mask = domains[cell];
        for (const color of colors) {
          if (!(mask & colorBit(color))) continue;
          domains[cell] = colorBit(color);
          visit(index + 1);
        }
        domains[cell] = mask;
      }
      visit(0);
      for (const i of cells) result[i] &= support[i];
      return;
    }
  }
  const support = findModel(cells, constraints, [...domains]);
  if (!support) throw new Error("Inconsistent color clues");
  for (const cell of cells) {
    for (const color of colors) {
      const bit = colorBit(color);
      if (!(result[cell] & bit) || (support[cell] & bit)) continue;
      const next = [...domains];
      next[cell] = bit;
      const found = findModel(cells, constraints, next);
      if (!found) result[cell] &= ~bit;
      else for (const index of cells) support[index] |= found[index];
    }
  }
}

function* clueGroups(
  size: BoardSize,
  domains: readonly number[],
  numbers: readonly (number | null)[],
  lines: readonly ColorLine[],
  maxClues?: 1 | 2 | 3,
) {
  const constraints = numbers.flatMap((value, cell) => value === null ? [] : [numberConstraint(size, cell, value)])
    .concat(lines.map((line) => lineConstraint(size, line)))
    .filter(({ cells }) => cells.some((cell) => knownColor(domains[cell]) === undefined));
  const byCell: number[][] = domains.map(() => []);
  constraints.forEach(({ cells }, index) => cells.forEach((cell) => {
    if (knownColor(domains[cell]) === undefined) byCell[cell].push(index);
  }));
  const links = constraints.map(({ cells }) => [...new Set(cells.flatMap((cell) => byCell[cell]))]);
  const visited = new Set<number>();
  for (let root = 0; root < constraints.length; root++) {
    if (maxClues !== undefined) {
      const seen = new Set<string>();
      function* visit(group: number[]): Generator<Constraint[]> {
        const key = group.join(",");
        if (seen.has(key)) return;
        seen.add(key);
        yield group.map((index) => constraints[index]);
        if (group.length === maxClues) return;
        for (const index of group) for (const other of links[index]) {
          if (other > root && !group.includes(other)) yield* visit([...group, other].sort((a, b) => a - b));
        }
      }
      yield* visit([root]);
    } else if (!visited.has(root)) {
      const group = [root];
      visited.add(root);
      for (const index of group) for (const other of links[index]) {
        if (!visited.has(other)) {
          group.push(other);
          visited.add(other);
        }
      }
      yield group.map((index) => constraints[index]);
    }
  }
}

// Long line clues can connect most of a large board into one search.
// Resolve cheap local consequences before branching across that component.
export function reduceLocalClues(size: BoardSize, domains: readonly number[], numbers: readonly (number | null)[], max: 2 | 3 = 3, lines: readonly ColorLine[] = []) {
  if (size < 6 || numbers.filter(value => value !== null).length + lines.length < 2) return domains;
  let current = domains;
  for (let limit: 1 | 2 | 3 = 1; ; ) {
    const next = inferColors(size, current, numbers, lines, limit, limit !== 1);
    if (next.some((mask, i) => mask !== current[i])) {
      current = next;
      limit = 1;
    } else if (limit === max) {
      return current;
    } else {
      limit = limit === 1 ? 2 : 3;
    }
  }
}

export function inferColors(
  size: BoardSize,
  domains: readonly number[],
  numbers: readonly (number | null)[],
  lines: readonly ColorLine[],
  maxClues?: 1 | 2 | 3,
  firstDeduction = false,
): number[] {
  if (maxClues === undefined) domains = reduceLocalClues(size, domains, numbers, lines.length ? 2 : 3, lines);
  const result = [...domains];
  for (const group of clueGroups(size, domains, numbers, lines, maxClues)) {
    deduceGroup(domains, group, result);
    if (firstDeduction && result.some((mask, cell) => mask !== domains[cell])) break;
  }
  if (result.some((mask) => !mask)) throw new Error("Inconsistent color clues");
  return result;
}

export function isUniqueColoring(
  size: BoardSize, domains: readonly number[], numbers: readonly (number | null)[], lines: readonly ColorLine[], solution: readonly Color[],
): boolean {
  domains = reduceLocalClues(size, domains, numbers, lines.length ? 2 : 3, lines);
  const unresolved = new Set(domains.flatMap((mask, cell) => knownColor(mask) === undefined ? [cell] : []));
  for (const group of clueGroups(size, domains, numbers, lines)) {
    const cells = [...new Set(group.flatMap((clue) => clue.cells))].filter((cell) => unresolved.has(cell));
    const known = [...domains];
    for (const cell of cells) {
      unresolved.delete(cell);
      const bit = colorBit(solution[cell]);
      const alternative = [...known];
      alternative[cell] &= ~bit;
      // A second solution is enough to reject the candidate board.
      if (findModel(cells, group, alternative, solution)) return false;
      known[cell] = bit;
    }
  }
  return unresolved.size === 0;
}
