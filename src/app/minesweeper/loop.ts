import type { BoardSize } from "./solver";

// Clockwise from north. Even indices are horizontal or vertical.
const directions = [[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1]];

function legalNeighborhood(mask: number) {
  const occupied = (d: number) => !!(mask & (1 << (d % 8)));
  const edges = [];
  for (let d = 0; d < 8; d++) {
    if (!occupied(d)) continue;
    if (d % 2) {
      const left = occupied(d + 7);
      const right = occupied(d + 1);
      // A solid 2x2 would be a closed square with no interior or a branch.
      if (left && right) return false;
      // When two cells meet via a right-angle corner the diagonal is
      // a shortcut across that corner, not another edge of the loop.
      if (left || right) continue;
    }
    edges.push(d);
  }
  if (edges.length !== 2) return false;
  const separation = edges[1] - edges[0];
  return Math.min(separation, 8 - separation) >= 2;
}

const patterns = Array.from({ length: 256 }, (_, i) => i).filter(legalNeighborhood);
const cache = new Map<number, { any: number; all: number }>();

function supported(fixed: number, possible: number) {
  const key = (fixed << 8) | possible;
  const cached = cache.get(key);
  if (cached) return cached;
  let any = 0;
  let all = 255;
  for (const pattern of patterns) {
    if ((pattern & fixed) !== fixed || (pattern & possible) !== pattern) continue;
    any |= pattern;
    all &= pattern;
  }
  const result = { any, all };
  cache.set(key, result);
  return result;
}

export function loopNeighborhoods(size: BoardSize) {
  return Array.from({ length: size ** 2 }, (_, i) => directions.flatMap(([dx, dy], d) => {
    const x = i % size + dx;
    const y = Math.floor(i / size) + dy;
    return x < 0 || x >= size || y < 0 || y >= size ? [] : [{ cell: y * size + x, flag: 1 << d }];
  }));
}

// Flood the complement from the boundary. Four-way steps cannot pass
// through a diagonal loop edge.
function enclosesCell(sides: number[][], occupied: (i: number) => boolean) {
  const outside = new Set<number>();
  for (let i = 0; i < sides.length; i++) {
    if (sides[i].length < 4 && !occupied(i)) outside.add(i);
  }
  for (const i of outside) for (const j of sides[i]) if (!occupied(j)) outside.add(j);
  return sides.some((_, i) => !occupied(i) && !outside.has(i));
}

export function narrowLoop(
  sides: number[][], neighborhoods: ReturnType<typeof loopNeighborhoods>,
  fixed: (i: number) => boolean, possible: (i: number) => boolean, next: number[], bit: number,
) {
  let count = 0;
  let complete = true;
  for (let i = 0; i < next.length; i++) {
    if (!possible(i)) continue;
    count++;
    if (!fixed(i)) complete = false;
    let required = 0;
    let available = 0;
    for (const { cell, flag } of neighborhoods[i]) {
      if (fixed(cell)) required |= flag;
      if (possible(cell)) available |= flag;
    }
    const { any, all } = supported(required, available);
    if (!any) {
      if (fixed(i)) return false;
      next[i] &= ~bit;
    } else if (fixed(i)) {
      for (const { cell, flag } of neighborhoods[i]) {
        if (all & flag) next[cell] &= bit;
        if (!(any & flag)) next[cell] &= ~bit;
      }
    }
  }
  return count >= 4 && (!complete || enclosesCell(sides, fixed));
}
