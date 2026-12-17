import type { ColorGame } from "./color-game";
import { allColors, findModel, lineConstraint, numberConstraint, propagate, type Constraint } from "./color-solver";
import { mineProblem, placementConstraints, type Placement } from "./placement";
import type { Game } from "./saved-game";
import { neighbors, type BoardSize } from "./solver";

type Source = { kind: "number" | "line" | "rule" | "mark"; index: number; constraints: Constraint[] };
export type HintReasons = {
  target: number;
  numbers: number[];
  lines: number[];
  rules: number[];
  marks: number[];
};

function ruleSources(size: BoardSize, rules: readonly Placement[]) {
  // Preserve palette indices even when testing just one horizontal rule.
  return rules.flatMap((rule, index): Source[] => rule === "none" ? [] : [{
    kind: "rule", index,
    constraints: placementConstraints(size, rules.map((r, i) => i === index ? r : "none")),
  }]);
}

// The game's hint is already proved. Remove a premise only if the opposite
// move is still impossible without it. A search timeout retains the premise.
function explain(domains: readonly number[], full: number, target: number, allowed: number, clues: Source[]): HintReasons {
  const marks = domains.flatMap((mask, index): Source[] => mask === full || index === target
    ? [] : [{ kind: "mark", index, constraints: [] }]);
  const opposite = domains[target] & ~allowed;
  function proves(sources: Source[], steps: number) {
    const trial = Array<number>(domains.length).fill(full);
    trial[target] = opposite;
    const constraints: Constraint[] = [];
    for (const { kind, index, constraints: group } of sources) {
      if (kind === "mark" || kind === "number") trial[index] &= domains[index];
      constraints.push(...group);
    }
    if (!steps) return !propagate(trial, constraints);
    const budget = { nodes: steps };
    const cells = [...new Set(constraints.flatMap(c => c.cells))];
    const alternative = findModel(cells, constraints, trial, undefined, budget);
    return !alternative && budget.nodes >= 0;
  }

  // Prefer a single direct clue, then propagation, then a bounded proof by
  // contradiction. Keep confirmed cells separate from the numbers on them.
  const single = clues.find(c => proves([c, ...marks], 0));
  let kept = [...(single ? [single] : clues), ...marks];
  const steps = single || proves(kept, 0) ? 0 : 96;
  for (const source of kept) {
    if (source === single) continue;
    const reduced = kept.filter(c => c !== source);
    if (proves(reduced, steps)) kept = reduced;
  }
  const indices = (kind: Source["kind"]) => kept.filter(c => c.kind === kind).map(c => c.index);
  return { target, numbers: indices("number"), lines: indices("line"), rules: indices("rule"), marks: indices("mark") };
}

export function colorReasons({ puzzle, domains, hint }: ColorGame) {
  if (!hint) return;
  const { size, count, numbers, lines, rules } = puzzle;
  const clues: Source[] = [];
  numbers.forEach((n, index) => {
    if (n !== null) clues.push({ kind: "number", index, constraints: [numberConstraint(size, index, n)] });
  });
  lines.forEach((line, index) => clues.push({ kind: "line", index, constraints: [lineConstraint(size, line)] }));
  clues.push(...ruleSources(size, rules ?? []));
  return explain(domains, allColors(count), hint.cell, hint.mask, clues);
}

export function mineReasons({ puzzle: { size }, visible, lineClues, rule, hint }: Game) {
  if (!hint) return;
  const clues: Source[] = [];
  const domains = visible.map(v => v === null ? 3 : v === "mine" ? 1 : 2);
  visible.forEach((n, index) => {
    if (typeof n === "number") clues.push({ kind: "number", index,
      constraints: [numberConstraint(size, index, neighbors(size, index).length - n)] });
  });
  // Do not bake flags or open cells into the line patterns. They must be
  // removable individually to identify which ones the player needs.
  const blank = visible.map(() => null);
  lineClues.forEach((line, index) => clues.push({ kind: "line", index,
    constraints: mineProblem(size, blank, [line], "none").constraints }));
  if (rule) clues.push(...ruleSources(size, [rule]));
  return explain(domains, 3, hint.cell, hint.mode === "flag" ? 1 : 2, clues);
}
