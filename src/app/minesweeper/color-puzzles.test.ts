import { asDraft } from "./color-generator";
import { playColor, requestColorHint, startColorGame } from "./color-game";
import { boardDistance, chooseColorPuzzle, lineImpact, matchesColorDifficulty, solveColors, type ColorPuzzle } from "./color-puzzles";
import { colorBit, colorCounts, colorLineValue, inferColors, knownColor, type Color } from "./color-solver";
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
        expect(lineImpact(puzzle)).toBeGreaterThanOrEqual(size);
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

test("探索の予算が尽きても一意に解ける難易度で返す", () => {
  const puzzle = chooseColorPuzzle(5, 4, "hard", "longest", true, false, undefined, 0);
  expect(puzzle.difficulty).toBe("easy");
  expect(matchesColorDifficulty(puzzle, puzzle.difficulty)).toBe(true);
  expect(lineImpact(puzzle)).toBeGreaterThanOrEqual(puzzle.size);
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

test("回転、反転、色名だけの変化は新しい配置として扱わない", () => {
  const puzzle = chooseColorPuzzle(4, 3, "easy", "none", false, false);
  const draft = asDraft(puzzle);
  const other = asDraft(puzzle);
  other.marks.reverse();
  other.solution = other.solution.reverse().map(color => ((color + 1) % 3) as Color);
  expect(boardDistance(4, draft, other)).toBe(0);
  other.marks[0] = other.marks[0] === "blank" ? "number" : "blank";
  expect(boardDistance(4, draft, other)).toBeGreaterThan(0);
});

test("大きな盤面も直前の問題からヒントと正解の配置を変えながら探索する", () => {
  const random = jest.spyOn(Math, "random").mockReturnValue(0.31);
  try {
    const previous = chooseColorPuzzle(8, 4, "hard", "longest", false, false);
    const next = chooseColorPuzzle(8, 4, "hard", "longest", false, false, previous, 64);
    expect(boardDistance(8, asDraft(previous), asDraft(next))).toBeGreaterThan(0);
    expect(matchesColorDifficulty(next, "hard")).toBe(true);
    expect(lineImpact(next)).toBeGreaterThanOrEqual(13);
  } finally {
    random.mockRestore();
  }
});
