import { colorBit, colors, lineConstraint, numberConstraint, propagate, type Constraint } from "./color-solver";
import type { ColorPuzzle } from "./color-puzzles";
import { getLinePatterns, lineCells, type LineClue } from "./line-clues";
import { neighbors, type BoardSize, type VisibleCell } from "./solver";

export const placements = {
  none: ["なし", "配置の制限はありません。"],
  cover: ["2×2必須", "どの2×2の範囲にも、対象が1個以上あります。"],
  equal: ["縦横均等", "どの行・列にも同じ個数あります。個数は推理します。"],
  short: ["三連禁止", "縦・横・斜めのどの方向にも3個以上連続しません。"],
  connected: ["ひとつなぎ", "縦・横・斜めをたどって、すべてがひとつにつながります。"],
  horizontal: ["横隣", "左右の少なくとも一方に次の色があります。"],
  loop: ["環状", "各マスの周囲8マスに同じ対象がちょうど2個あり、全体で1つの輪を作ります。"],
  knight: ["桂馬禁止", "縦に2マス・横に1マス、または縦に1マス・横に2マス離れた位置に同じ対象を置けません。"],
  groups: ["同じ塊", "縦横でつながる塊はすべて同じ大きさです。2・3・4個のどれかを推理します。斜めは別の塊です。"],
} as const;
export type Placement = keyof typeof placements;
export const ruleNames = Object.keys(placements) as Placement[];
export const mineRuleNames = ruleNames.filter(rule => rule !== "horizontal");
export const nextColorIndex = (color: number, count: number) => (color + 1) % count;

export function validRules(value: unknown, count: number): value is Placement[] {
  return Array.isArray(value) && value.length === count && value.every(rule => ruleNames.includes(rule));
}

function component(start: number, adjacent: number[][], allowed: (i: number) => boolean) {
  const seen = new Set([start]);
  for (const cell of seen) for (const next of adjacent[cell]) if (allowed(next)) seen.add(next);
  return seen;
}

// Work on the entire board so separate components and lines share the
// same unknown size. The optional target is used only to construct answers.
export function placementConstraints(size: BoardSize, rules: readonly Placement[], targets: number[] = []): Constraint[] {
  const cells = Array.from({ length: size ** 2 }, (_, i) => i);
  const around = cells.map(i => neighbors(size, i));
  const sides = around.map((list, i) => list.filter(j => i % size === j % size || Math.abs(i - j) === 1));
  const lines = cells.slice(0, size).flatMap(index => [
    lineCells(size, { axis: "row", index }), lineCells(size, { axis: "column", index }),
  ]);
  const constraints: Constraint[] = [];
  rules.forEach((rule, color) => {
    if (rule === "none") return;
    const bit = 1 << color;
    if (rule === "horizontal") {
      const target = 1 << nextColorIndex(color, rules.length);
      for (const i of cells) {
        const horizontal = sides[i].filter(j => Math.abs(i - j) === 1);
        constraints.push({ cells: [i, ...horizontal], narrow(masks) {
          const next = [...masks];
          const options = masks.slice(1).map(mask => mask & target);
          if (!options.some(Boolean)) next[0] &= ~bit;
          else if (masks[0] === bit && options.filter(Boolean).length === 1) next[1 + options.indexOf(target)] = target;
          return next;
        } });
      }
      return;
    }
    if (rule === "knight") {
      // Only positive row offsets are needed. Each pair is checked both ways.
      const pairs: [number, number][] = [];
      for (const i of cells) for (const dx of [-2, -1, 1, 2]) {
        const j = i + (3 - Math.abs(dx)) * size + dx;
        if (i % size + dx >= 0 && i % size + dx < size && j < cells.length) pairs.push([i, j]);
      }
      constraints.push({ cells, narrow(masks) {
        const next = [...masks];
        for (const [a, b] of pairs) {
          if (masks[a] === bit) next[b] &= ~bit;
          if (masks[b] === bit) next[a] &= ~bit;
        }
        return next;
      } });
      return;
    }
    const windows: number[][] = [];
    if (rule === "cover" || rule === "short") for (const i of cells) {
      const x = i % size;
      if (rule === "cover") {
        if (x + 1 < size && i + size < cells.length) windows.push([i, i + 1, i + size, i + size + 1]);
      } else {
        for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
          const step = dy * size + dx;
          if (x + 2 * dx >= 0 && x + 2 * dx < size && i + 2 * step < cells.length) windows.push([i, i + step, i + 2 * step]);
        }
      }
    }
    constraints.push({ cells, narrow(masks) {
      const next = [...masks];
      const possible = (i: number) => !!(masks[i] & bit);
      const fixed = (i: number) => masks[i] === bit;
      const fail = () => masks.map(() => 0);
      if (rule === "cover" || rule === "short") {
        for (const window of windows) {
          const options = window.filter(i => rule === "cover" ? possible(i) : !fixed(i));
          if (!options.length) return fail();
          if (options.length === 1) next[options[0]] &= rule === "cover" ? bit : ~bit;
        }
      } else if (rule === "equal") {
        const bounds = lines.map(line => [line.filter(fixed).length, line.filter(possible).length]);
        const low = Math.max(targets[color] ?? 0, ...bounds.map(b => b[0]));
        const high = Math.min(targets[color] ?? size, ...bounds.map(b => b[1]));
        if (low > high) return fail();
        lines.forEach((line, j) => {
          for (const i of line) {
            if (bounds[j][0] === high && !fixed(i)) next[i] &= ~bit;
            if (bounds[j][1] === low && possible(i)) next[i] &= bit;
          }
        });
      } else if (rule === "connected" || rule === "loop") {
        if (rule === "loop") {
          // A connected finite graph of degree two is a single cycle.
          for (const i of cells) {
            if (!possible(i)) continue;
            const adjacent = around[i];
            const degree = adjacent.filter(fixed).length;
            const capacity = adjacent.filter(possible).length;
            if (degree > 2 || capacity < 2) next[i] &= ~bit;
            if (!fixed(i)) continue;
            for (const j of adjacent) {
              if (degree === 2 && !fixed(j)) next[j] &= ~bit;
              if (capacity === 2 && possible(j)) next[j] &= bit;
            }
          }
        }
        const first = cells.find(fixed);
        if (first === undefined) return cells.some(possible) ? next : fail();
        const reachable = component(first, around, possible);
        for (const i of cells) if (!reachable.has(i)) next[i] &= ~bit;
        if (reachable.size < 2) return fail();
        // A one-cell exit from a fixed island is mandatory if another
        // island exists (or the first cell would otherwise be isolated).
        const island = component(first, around, fixed);
        if (island.size === 1 || cells.some(i => fixed(i) && !island.has(i))) {
          const exits = new Set<number>();
          for (const i of island) for (const j of around[i]) if (possible(j) && !fixed(j)) exits.add(j);
          if (!exits.size) return fail();
          if (exits.size === 1) next[[...exits][0]] &= bit;
        }
      } else {
        const seen = new Set<number>();
        const parts = [];
        let low = targets[color] ?? 2;
        let high = targets[color] ?? 4;
        for (const i of cells) {
          if (!fixed(i) || seen.has(i)) continue;
          const part = component(i, sides, fixed);
          const border = new Set<number>();
          for (const j of part) {
            seen.add(j);
            for (const k of sides[j]) if (!fixed(k) && possible(k)) border.add(k);
          }
          low = Math.max(low, part.size);
          if (!border.size) high = Math.min(high, part.size);
          parts.push({ size: part.size, border });
        }
        if (low > high) return fail();
        for (const part of parts) {
          if (part.size === high) for (const j of part.border) next[j] &= ~bit;
          if (part.size < low && part.border.size === 1) next[[...part.border][0]] &= bit;
        }
        for (const i of cells) if (!sides[i].some(possible)) next[i] &= ~bit;
      }
      return next;
    } });
  });
  return constraints;
}

export function colorConstraints({ size, numbers, lines, rules }: ColorPuzzle) {
  return [
    ...numbers.flatMap((n, i) => n === null ? [] : [numberConstraint(size, i, n)]),
    ...lines.map(line => lineConstraint(size, line)),
    ...placementConstraints(size, rules ?? []),
  ];
}

// Bit 1 is a mine, bit 2 is a safe cell. A revealed number counts mines,
// so its same-color count is the complementary number of safe neighbors.
export function mineProblem(size: BoardSize, visible: readonly VisibleCell[], lines: readonly LineClue[], rule: Placement) {
  const domains = visible.map(v => v === null ? 3 : v === "mine" ? 1 : 2);
  const constraints = visible.flatMap((n, i) => typeof n === "number"
    ? [numberConstraint(size, i, neighbors(size, i).length - n)] : []);
  for (const line of lines) {
    const pattern = getLinePatterns(size, visible, line);
    if (!pattern) continue;
    constraints.push({ cells: pattern.cells, narrow(masks) {
      const support = masks.map(() => 0);
      for (const p of pattern.patterns) {
        const bits = masks.map((_, i) => p & (1 << i) ? 1 : 2);
        if (bits.every((bit, i) => masks[i] & bit)) bits.forEach((bit, i) => { support[i] |= bit; });
      }
      return support;
    } });
  }
  constraints.push(...placementConstraints(size, [rule]));
  return { domains, constraints };
}

// Stop at two witnesses. Exhausting the budget must never prove uniqueness.
export function search(initial: readonly number[], constraints: Constraint[], budget: number, random = false) {
  const models: number[][] = [];
  let depth = 0;
  const order = initial.map((_, i) => i);
  if (random) for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  function visit(domains: number[], level: number) {
    if (--budget < 0 || !propagate(domains, constraints)) return;
    depth = Math.max(depth, level);
    let index = -1;
    let width = 5;
    for (const i of order) {
      const mask = domains[i];
      if (!(mask & (mask - 1))) continue;
      const count = colors.filter(c => mask & colorBit(c)).length;
      if (count < width) { width = count; index = i; }
      if (width === 2) break;
    }
    if (index < 0) { models.push(domains); return; }
    const bits = colors.map(colorBit).filter(bit => domains[index] & bit);
    const offset = random ? Math.floor(Math.random() * bits.length) : 0;
    for (let i = 0; i < bits.length; i++) {
      const next = [...domains];
      next[index] = bits[(i + offset) % bits.length];
      visit(next, level + 1);
      if (budget < 0 || models.length >= (random ? 1 : 2)) break;
    }
  }
  visit([...initial], 0);
  return { models, depth, unique: !random && budget >= 0 && models.length === 1 };
}
