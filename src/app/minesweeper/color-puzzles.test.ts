import { buildCore, expand } from "./color-generator";
import { overlapSeeds } from "./color-layouts";
import { playColor, requestColorHint, startColorGame } from "./color-game";
import { chooseColorPuzzle, matchesColorDifficulty, solveColors, type ColorPuzzle } from "./color-puzzles";
import { colorBit, colorCounts, colorLineValue, colors, inferColors, knownColor, type Color } from "./color-solver";
import { lineModes } from "./line-clues";
import { clueLimits, difficulties } from "./puzzles";
import { boardSizes, neighbors } from "./solver";

const lineBounds = { 4: [1, 3], 5: [1, 4], 6: [2, 4], 7: [2, 5], 8: [3, 5] };

const switches = [false, true];
const configurations = boardSizes.flatMap((size) => colorCounts.flatMap((count) => difficulties.flatMap((difficulty) =>
  lineModes.flatMap((mode) => switches.flatMap((colorless) => switches.map((mystery) =>
    ({ size, count, difficulty, mode, colorless, mystery }),
  ))),
)));

test.each(configurations)(
  "$size×$size / $count色 / $difficulty / $mode / 無色:$colorless / ？:$mystery",
  ({ size, count, difficulty, mode, colorless, mystery }) => {
    const random = jest.spyOn(Math, "random").mockReturnValue(0.31);
    try {
      const puzzle = chooseColorPuzzle(size, count, difficulty, mode, colorless, mystery);
      const { initial, solution, numbers, lines } = puzzle;
      expect(solution).toHaveLength(size ** 2);
      expect(new Set(solution).size).toBe(count);
      const blank = initial.filter((mask, cell) => knownColor(mask) === undefined && numbers[cell] === null);
      expect(blank.length).toBeGreaterThanOrEqual(Math.ceil(size ** 2 / 2));
      expect(numbers.some((value, cell) => value !== null && knownColor(initial[cell]) === undefined)).toBe(colorless);
      expect(puzzle.mystery.some(Boolean)).toBe(mystery);
      numbers.forEach((value, cell) => {
        if (puzzle.mystery[cell]) expect(value).toBeNull();
        if (value !== null) expect(value).toBe(neighbors(size, cell).filter((other) => solution[cell] === solution[other]).length);
      });
      if (mode === "none") {
        expect(lines).toHaveLength(0);
      } else {
        const [min, max] = lineBounds[size];
        for (const axis of ["row", "column"]) {
          const indices = lines.filter((clue) => clue.axis === axis).map((clue) => clue.index);
          expect(indices.length).toBeGreaterThanOrEqual(min);
          expect(indices.length).toBeLessThanOrEqual(max);
          expect(new Set(indices).size).toBe(indices.length);
        }
        for (const line of lines) {
          const sequence = solution.filter((_, cell) => (line.axis === "row" ? Math.floor(cell / size) : cell % size) === line.index);
          expect(line.mode).toBe(mode);
          expect(line.value).toBe(colorLineValue(line, sequence));
        }
        if (mode === "longest") expect(lines.some((clue) => clue.value > 1)).toBe(true);
      }
      expect(solveColors(puzzle, clueLimits[difficulty])).toBe(true);
      expect(difficulties.indexOf(puzzle.difficulty)).toBeLessThanOrEqual(difficulties.indexOf(difficulty));
      expect(matchesColorDifficulty(puzzle, puzzle.difficulty)).toBe(true);
    } finally {
      random.mockRestore();
    }
  },
);

test("行列のブロックは1マスの塊も数え、最大長は最長の同色の塊を数える", () => {
  const sequence = [0, 1, 1, 1, 0] as const;
  const row = { axis: "row", index: 0 } as const;
  expect(colorLineValue({ ...row, mode: "count", color: 0 }, sequence)).toBe(2);
  expect(colorLineValue({ ...row, mode: "blocks" }, sequence)).toBe(3);
  expect(colorLineValue({ ...row, mode: "longest" }, sequence)).toBe(3);
});

test("無色の0と行の色数を組み合わせると、0のマス自身の色も確定できる", () => {
  const domains = Array<number>(16).fill(1);
  domains[0] = 7;
  const numbers = Array<number | null>(16).fill(null);
  numbers[0] = 0;
  expect(inferColors(4, domains, numbers, [], 2)[0]).toBe(6);
  expect(inferColors(4, domains, numbers, [{ axis: "row", index: 0, mode: "count", color: 1, value: 0 }], 2)[0]).toBe(4);
});

test("列のブロック数では赤と青の両方が成立しても、無色マスの数字から赤に確定する", () => {
  const domains = [
    1, 2, 2, 1, 2,
    2, 1, 2, 2, 3,
    2, 1, 2, 2, 1,
    1, 1, 2, 2, 1,
    2, 1, 2, 2, 1,
  ];
  const numbers = Array<number | null>(25).fill(null);
  const lines = [{ axis: "column", index: 4, mode: "blocks", value: 2 }] as const;
  expect(inferColors(5, domains, numbers, lines, 2)[9]).toBe(3);
  numbers[9] = 2;
  expect(inferColors(5, domains, numbers, lines, 2)[9]).toBe(1);
});

test("正解データと一致しても根拠のない除外はミスになり、ヒントは確定した除外を1色だけ適用する", () => {
  const solution = Array<Color>(16).fill(0);
  solution[1] = 1;
  const initial = solution.map(colorBit);
  initial[1] = 7;
  const puzzle: ColorPuzzle = {
    size: 4, count: 3, solution, initial, numbers: initial.map(() => null), mystery: initial.map(() => false),
    lines: [{ axis: "row", index: 0, mode: "count", color: 0, value: 3 }],
  };
  const game = { ...startColorGame(puzzle, "easy"), selected: 2 as const };
  const tried = playColor(game, 1, true);
  expect(tried.misses).toBe(1);
  expect(tried.domains).toEqual(initial);

  const highlighted = requestColorHint(tried);
  expect(highlighted.domains).toEqual(initial);
  expect(highlighted.hints).toBe(1);
  const applied = requestColorHint(highlighted);
  expect(applied.hints).toBe(2);
  expect(applied.domains[1]).toBe(6);
  expect(applied.hint).toBeNull();
});

test("同じ生成条件が連続しても色の配置は直前と異なる", () => {
  const random = jest.spyOn(Math, "random").mockReturnValue(0.31);
  try {
    const first = chooseColorPuzzle(4, 2, "easy", "count", true, false);
    const next = chooseColorPuzzle(4, 2, "easy", "count", true, false, first);
    expect(next.solution).not.toEqual(first.solution);
    expect(solveColors(next, 2)).toBe(true);
  } finally {
    random.mockRestore();
  }
});

test("難しい候補がないときは普通の候補を残し、難易度を実際の解法に合わせる", () => {
  const random = jest.spyOn(Math, "random").mockReturnValue(0.31);
  try {
    const puzzle = chooseColorPuzzle(5, 4, "hard", "none", false, false);
    expect(puzzle.difficulty).toBe("normal");
    expect(solveColors(puzzle, 2)).toBe(false);
    expect(solveColors(puzzle, 3)).toBe(true);
    random.mockReturnValue(0.73);
    expect(chooseColorPuzzle(5, 4, "hard", "none", false, false).difficulty).toBe("hard");
  } finally {
    random.mockRestore();
  }
});

test("向きと配色を固定しても、ヒントの位置が変わる", () => {
  const random = jest.spyOn(Math, "random").mockReturnValue(0.99);
  try {
    const layouts = new Set([0.11, 0.31, 0.58, 0.73].map(sample => {
      random.mockReturnValueOnce(sample);
      const puzzle = chooseColorPuzzle(4, 3, "easy", "none", false, false);
      return puzzle.numbers.map(value => value === null ? "." : "o").join("");
    }));
    expect(layouts.size).toBeGreaterThan(1);
  } finally {
    random.mockRestore();
  }
});

test("外側だけで解け、単独の数字だけでは解けない配置を使う", () => {
  for (const size of [6, 7, 8] as const) for (const count of colorCounts) {
    const core = buildCore(count, false, 1);
    for (const seed of overlapSeeds[size][count]) {
      const board = expand(core, size, seed, colors);
      const inside = (cell: number) => cell % size < 4 && Math.floor(cell / size) < 4;
      const initial = board.initial.map((mask, i) => inside(i) ? colorBit(board.solution[i]) : mask);
      const numbers = board.numbers.map((value, i) => inside(i) ? null : value);
      expect(solveColors({ ...board, initial, numbers }, 3)).toBe(true);
      expect(afterSingles({ ...board, initial, numbers }).some(mask => knownColor(mask) === undefined)).toBe(true);
    }
  }
});

function afterSingles(puzzle: ColorPuzzle) {
  let domains = puzzle.initial;
  while (true) {
    const next = inferColors(puzzle.size, domains, puzzle.numbers, puzzle.lines, 1);
    if (next.every((mask, i) => mask === domains[i])) return next;
    domains = next;
  }
}

test.each(lineModes)("8×8・4色・難しいでは単独ヒントを使い切っても盤面全体に推理が残る / %s", mode => {
  const random = jest.spyOn(Math, "random");
  try {
    for (const sample of [0.11, 0.31, 0.54, 0.99]) {
      random.mockReturnValue(sample);
      const puzzle = chooseColorPuzzle(8, 4, "hard", mode, false, false);
      expect(puzzle.difficulty).toBe("hard");
      const domains = afterSingles(puzzle);
      const remaining = [0, 0, 0, 0];
      domains.forEach((mask, i) => {
        if (knownColor(mask) === undefined) remaining[Number(i % 8 >= 4) + 2 * Number(i >= 32)]++;
      });
      expect(Math.min(...remaining)).toBeGreaterThanOrEqual(3);
      expect(remaining.reduce((a, b) => a + b)).toBeGreaterThanOrEqual(28);
    }
  } finally {
    random.mockRestore();
  }
});
