import { makeLineClue, type LineClue } from "./line-clues";
import { choosePuzzle, difficulties, getLineLayouts, getPuzzleLayouts, restorePuzzle } from "./puzzles";
import { boardSizes, decodePuzzle, inferCells, inferFromClue, inferUniqueLine, revealSafeCells, type Puzzle } from "./solver";

const expectedLineCounts = { 4: [1, 3], 5: [1, 4], 6: [2, 4], 7: [2, 5], 8: [3, 5] };

function canClear(puzzle: Puzzle, limit?: 2 | 3, requireAllMines = false, lines: readonly LineClue[] = []): boolean {
  let visible = puzzle.initial;
  while (visible.some((cell, index) => cell === null && (requireAllMines || puzzle.solution[index] !== "mine"))) {
    const { safe, mines } = inferCells(puzzle.size, visible, limit, lines);
    if (safe.size === 0 && mines.size === 0) return false;
    const next = revealSafeCells(puzzle, visible, safe);
    for (const cell of mines) {
      expect(puzzle.solution[cell]).toBe("mine");
      next[cell] = "mine";
    }
    visible = next;
  }
  return true;
}

describe.each(boardSizes)("一辺 %i の盤面", (size) => {
  test.each(["easy", "normal", "hard"] as const)("%s の全問題が指定の難易度で解ける", (difficulty) => {
    const limit = difficulty === "easy" ? 2 : difficulty === "normal" ? 3 : undefined;
    const layouts = getPuzzleLayouts(size, difficulty);
    expect(layouts.filter((layout) => {
      const puzzle = decodePuzzle(size, layout);
      return canClear(puzzle, limit)
        && (difficulty === "easy" || !canClear(puzzle, difficulty === "normal" ? 2 : 3));
    })).toEqual(layouts);
  });

  test.each(["easy", "normal", "hard"] as const)("%s の？マス付き問題で全地雷を特定できる", (difficulty) => {
    const limit = difficulty === "easy" ? 2 : difficulty === "normal" ? 3 : undefined;
    const layouts = getPuzzleLayouts(size, difficulty, true);
    expect(layouts.length).toBeGreaterThan(1);
    expect(layouts.filter((layout) => {
      const puzzle = decodePuzzle(size, layout);
      return canClear(puzzle, limit, true)
        && (difficulty === "easy" || !canClear(puzzle, difficulty === "normal" ? 2 : 3));
    })).toEqual(layouts);
  });

  test.each(["easy", "normal", "hard"] as const)("%s の？マス付き問題では数字をさらに1マス隠せない", (difficulty) => {
    const limit = difficulty === "easy" ? 2 : difficulty === "normal" ? 3 : undefined;
    const layouts = getPuzzleLayouts(size, difficulty, true);
    const expandable = layouts.filter((layout) => [...layout].some((cell, index) => {
      if (cell !== "o" && cell !== ".") return false;
      const masked = layout.slice(0, index) + (cell === "o" ? "?" : "x") + layout.slice(index + 1);
      return canClear(decodePuzzle(size, masked), limit, true);
    }));
    expect(expandable).toEqual([]);
  });

  test.each(["easy", "normal", "hard"] as const)("%s の行列付き問題が表示本数と難易度の条件を満たす", (difficulty) => {
    const limit = difficulty === "easy" ? 2 : difficulty === "normal" ? 3 : undefined;
    const [min, max] = expectedLineCounts[size];
    for (const mystery of [false, true]) {
      for (const mode of ["count", "blocks", "longest"] as const) {
        const layouts = getLineLayouts(size, difficulty, mode, mystery);
        expect(layouts.length).toBeGreaterThan(1);
        expect(layouts.filter(({ layout, rows, columns }) => {
          if ([rows, columns].some((indices) => indices.length < min || indices.length > max
            || new Set(indices).size !== indices.length)) return false;
          const puzzle = decodePuzzle(size, layout);
          const lines = [
            ...rows.map((row) => makeLineClue(puzzle, mode, "row", row)),
            ...columns.map((column) => makeLineClue(puzzle, mode, "column", column)),
          ];
          return canClear(puzzle, limit, mystery, lines)
            && (difficulty === "easy" || !canClear(puzzle, difficulty === "normal" ? 2 : 3, false, lines));
        })).toEqual(layouts);
      }
    }
  });

  test.each(difficulties)("%s の最大長は連続で盤面を作っても1以外の数字が表示される", (difficulty) => {
    const random = jest.spyOn(Math, "random");
    try {
      for (const mysteryCells of [false, true]) {
        const options = { mysteryCells, lineMode: "longest" } as const;
        const count = getLineLayouts(size, difficulty, options.lineMode, mysteryCells).length;
        for (let index = 0; index < count; index++) {
          random.mockReturnValue((index + 0.5) / count);
          const first = choosePuzzle(size, difficulty, "", options);
          const next = choosePuzzle(size, difficulty, first.layout, options);
          expect(first.lineClues.some(({ value }) => value !== 1)).toBe(true);
          expect(next.lineClues.some(({ value }) => value !== 1)).toBe(true);
          expect(next.layout).not.toBe(first.layout);
        }
      }
    } finally {
      random.mockRestore();
    }
  });
});

test("以前保存した行列の最大長がすべて1の盤面も復元できる", () => {
  const board = restorePuzzle(5, "normal", "?x*?ox*xxoo.o*x.o**xxx?xo", "longest", { rotations: 0, flip: false });
  expect(board?.lineClues).toEqual([
    { axis: "row", index: 0, mode: "longest", value: 1 },
    { axis: "column", index: 1, mode: "longest", value: 1 },
  ]);
});

test("3枚までのどの組み合わせでも決まらないとき、全数字で確定できるマスだけを返す", () => {
  const { size, initial } = decodePuzzle(4, "**o.o...o..o*.o*");

  expect(inferCells(size, initial, 3)).toEqual({ safe: new Set(), mines: new Set() });
  expect(inferCells(size, initial)).toEqual({ safe: new Set([3, 13]), mines: new Set([0]) });
});

test("1マスの一括操作では、新たに開いた0の周囲へ連鎖しない", () => {
  const puzzle = decodePuzzle(4, "o.............**");
  const { safe } = inferFromClue(puzzle.size, puzzle.initial, 0);

  const visible = revealSafeCells(puzzle, puzzle.initial, safe, { expandZeros: false });

  expect(visible.slice(0, 7)).toEqual([0, 0, null, null, 0, 0, null]);
});

test("？マスは数字の代わりに表示され、元の数字が0でも推論や自動開封には使わない", () => {
  const puzzle = decodePuzzle(4, ["?x..", "....", "....", "...*"].join(""));
  const visible = revealSafeCells(puzzle, puzzle.initial, [1]);

  expect(visible.slice(0, 4)).toEqual(["?", "?", null, null]);
  expect(inferCells(puzzle.size, visible)).toEqual({ safe: new Set(), mines: new Set() });
  expect(inferFromClue(puzzle.size, visible, 0)).toEqual({ safe: new Set(), mines: new Set() });
});

test("行の地雷数、塊の数、最大長を区別して表示する", () => {
  const puzzle = decodePuzzle(5, ["***.*", ".....", ".....", ".....", "....."].join(""));
  const values = (["count", "blocks", "longest"] as const).map((mode) => makeLineClue(puzzle, mode, "row", 0).value);
  expect(values).toEqual([4, 2, 3]);
});

test.each(["count", "blocks", "longest"] as const)("行列の%sと盤面の数字を1つずつ組み合わせて地雷を確定する", (mode) => {
  const puzzle = decodePuzzle(4, ["*...", "..o.", "....", "...."].join(""));
  const row = makeLineClue(puzzle, mode, "row", 0);

  expect(inferCells(4, puzzle.initial, 1, [row]).mines).not.toContain(0);
  expect(inferCells(4, puzzle.initial, 2, [row]).mines).toEqual(new Set([0]));
});

test("ブロック数を満たす全配置に共通する地雷と安全マスだけを反映する", () => {
  const visible = Array(49).fill(null);
  visible[3] = visible[6] = 1;
  const row = { axis: "row", index: 0, mode: "blocks", value: 3 } as const;
  expect(inferUniqueLine(7, visible, row)).toEqual({ mines: new Set([0, 2]), safe: new Set([1]) });
});

test("最大長に達した旗の両側は残りの配置が未確定でも開ける", () => {
  const visible = Array(36).fill(null);
  visible[7] = visible[13] = "mine";
  const column = { axis: "column", index: 1, mode: "longest", value: 2 } as const;
  expect(inferUniqueLine(6, visible, column)).toEqual({ safe: new Set([1, 19]), mines: new Set() });
  visible[1] = 1;
  expect(inferUniqueLine(6, visible, column).safe).toEqual(new Set([19]));
});

test("最大長に達する前でも配置が一通りに絞れたら行全体を一括操作できる", () => {
  const puzzle = decodePuzzle(4, ["**.o", "....", "....", "...."].join(""));
  const row = makeLineClue(puzzle, "longest", "row", 0);
  expect(inferUniqueLine(4, puzzle.initial, row)).toEqual({ safe: new Set(), mines: new Set() });

  const visible = [...puzzle.initial];
  visible[0] = "mine";
  expect(inferUniqueLine(4, visible, row)).toEqual({ safe: new Set([2]), mines: new Set([1]) });
});

test("回転・反転した行列と？マスを組み合わせても指定の難易度で解ける", () => {
  const random = jest.spyOn(Math, "random").mockReturnValueOnce(0).mockReturnValueOnce(0.3).mockReturnValueOnce(0.1);
  try {
    const { puzzle, lineClues } = choosePuzzle(4, "hard", "", { mysteryCells: true, lineMode: "blocks" });
    expect(lineClues.map((clue) => clue.axis)).toEqual(["column", "column", "row"]);
    for (const clue of lineClues) {
      expect(clue).toEqual(makeLineClue(puzzle, "blocks", clue.axis, clue.index));
    }
    expect(canClear(puzzle, undefined, true, lineClues)).toBe(true);
    expect(canClear(puzzle, 3, false, lineClues)).toBe(false);
  } finally {
    random.mockRestore();
  }
});
