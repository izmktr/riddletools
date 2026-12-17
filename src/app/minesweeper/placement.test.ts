import { colorConstraints, placementConstraints, search, type Placement } from "./placement";
import { propagate } from "./color-solver";
import { generateRuleBoard, checkMines, ruleMoves } from "./placement-generator";
import { playColor, requestColorHint, startColorGame } from "./color-game";
import { lineImpact, matchesColorDifficulty } from "./color-puzzles";
import { generator } from "./color-generator";

function accepts(rule: Placement, rows: string[]) {
  return propagate([...rows.join("")].map(c => c === "#" ? 1 : 2), placementConstraints(4, [rule]));
}

test("重なりも含めて2×2に1個以上。複数個でもよい", () => {
  expect(accepts("cover", ["####","....","####","...."])).toBe(true);
  expect(accepts("cover", ["####","#..#","#..#","####"])).toBe(false);
});

test("個数を指定せず行・列のすべてを比較する", () => {
  expect(accepts("equal", ["##..","..##","#.#.",".#.#"])).toBe(true);
  expect(accepts("equal", ["##..","##..","##..","##.."])).toBe(false);
});

test.each([[0,1,2], [0,4,8], [0,5,10], [3,6,9]])("三連禁止で%pから始まる並びを除く", (a,b,c) => {
  const masks = Array(16).fill(3);
  masks[a] = masks[b] = 1;
  expect(propagate(masks, placementConstraints(4, ["short"]))).toBe(true);
  expect(masks[c]).toBe(2);
});

test("斜めは接続。孤立マスがなくても分離した塊は不可", () => {
  expect(accepts("connected", ["#...",".#..","..#.","...#"])).toBe(true);
  expect(accepts("connected", ["##..","....","....","..##"])).toBe(false);
});

test("横隣は左右だけを参照し、行をまたがず最後の色から赤に戻る", () => {
  const masks = Array(16).fill(7);
  masks[3] = 4;
  masks[4] = 1;
  masks[8] = masks[10] = 2;
  expect(propagate(masks, placementConstraints(4, ["none", "none", "horizontal"]))).toBe(true);
  expect(masks[2]).toBe(1);
  expect(masks[5]).toBe(7);
  expect(masks[9]).toBe(3);
  const reverse = Array(16).fill(2);
  expect(propagate(reverse, placementConstraints(4, ["horizontal", "none"]))).toBe(true);
});

test("環状は内側のあるひし形・直角の四角形・斜めと直角を含む輪を許可する", () => {
  expect(accepts("loop", ["###.","#.#.","###.","...."])).toBe(true);
  expect(accepts("loop", ["###.","#..#","###.","...."])).toBe(true);
  expect(accepts("loop", [".#..","#.#.",".#..","...."])).toBe(true);
});

test("環状は単独、45度を含む三角形、内側のない輪、端点、分岐を許可しない", () => {
  expect(accepts("loop", ["....","..#.","....","...."])).toBe(false);
  expect(accepts("loop", ["##..","#...","....","...."])).toBe(false);
  expect(accepts("loop", ["###.","#.#.","####","...."])).toBe(false);
  expect(accepts("loop", [".#..","#.#.","....","...."])).toBe(false);
  expect(accepts("loop", ["##..","##..","....","...."])).toBe(false);
  expect(accepts("loop", ["##..","#...","...#","..##"])).toBe(false);
  const two = [".#....", "#.#...", ".#....", "....#.", "...#.#", "....#."];
  const masks = [...two.join("")].map(c => c === "#" ? 1 : 2);
  expect(propagate(masks, placementConstraints(6, ["loop"]))).toBe(false);
});

test("環状が盤面の角を通ると縦横の隣が確定し、斜めは除外される", () => {
  const masks = Array(16).fill(3);
  masks[0] = 1;
  expect(propagate(masks, placementConstraints(4, ["loop"]))).toBe(true);
  expect(masks[1]).toBe(1);
  expect(masks[4]).toBe(1);
  expect(masks[5]).toBe(2);
});

test("桂馬禁止で中央から8方向を否定し、端からは盤内のみに限定する", () => {
  for (const [cell, forbidden] of [[12, [1,3,5,9,15,19,21,23]], [0, [7,11]]] as const) {
    const masks = Array(25).fill(7);
    masks[cell] = 2;
    expect(propagate(masks, placementConstraints(5, ["none", "knight", "none"]))).toBe(true);
    expect(masks.flatMap((m, i) => m === 5 ? [i] : [])).toEqual(forbidden);
  }
  expect(accepts("knight", ["#...","..#.","....","...."])).toBe(false);
});

test.each(["loop", "horizontal", "knight"] as const)("%sを使う問題を生成し、配置条件を外すと別解がある", rule => {
  const random = generator(718);
  const mock = jest.spyOn(Math, "random").mockImplementation(() => random(65536) / 65536);
  try {
    const opts = { size: 4, difficulty: "hard", mode: "none", colorless: false, mystery: false } as const;
    const board = generateRuleBoard({ ...opts, count: 3, rules: ["none", "none", rule] });
    if (!board || "layout" in board) throw Error("missing color puzzle");
    expect(matchesColorDifficulty(board, board.difficulty)).toBe(true);
    expect(search(board.initial, colorConstraints({ ...board, rules: [] }), 512).models.length).toBe(2);
    const mine = generateRuleBoard({ ...opts, count: "mine", rules: [rule] });
    if (rule === "horizontal") expect(mine).toBeNull();
    else {
      if (!mine || !("layout" in mine)) throw Error("missing mine puzzle");
      expect(checkMines(4, mine.puzzle.initial, [], rule).unique).toBe(true);
      expect(checkMines(4, mine.puzzle.initial, [], "none").models.length).toBe(2);
    }
  } finally {
    mock.mockRestore();
  }
});

test("同数塊だけは上下左右で数え、サイズを全体で共有する", () => {
  expect(accepts("groups", ["##..","..##","....","...."])).toBe(true);
  expect(accepts("groups", ["##..","#...","...#","..##"])).toBe(true);
  expect(accepts("groups", ["##..","##..","..##","..##"])).toBe(true);
  expect(accepts("groups", ["##..","....","..##","...#"])).toBe(false);
  expect(accepts("groups", ["####","#...","....","...."])).toBe(false);
  expect(accepts("groups", ["#...",".#..","....","...."])).toBe(false);
});

test("別の色の配置制約を同時に適用し、探索打ち切りを一意とみなさない", () => {
  const masks = Array(16).fill(7);
  masks[0] = masks[1] = masks[4] = 2;
  expect(propagate(masks, placementConstraints(4, ["cover", "short", "none"]))).toBe(true);
  expect(masks[5]).toBe(1);
  expect(masks[2]).toBe(5);
  expect(search([3], [], 2).unique).toBe(false);
});

test("生成した配置ルールが実際に必要で、ヒントと操作でも使用する", () => {
  const random = generator(198);
  const mock = jest.spyOn(Math, "random").mockImplementation(() => random(65536) / 65536);
  try {
    const options = { size: 4, difficulty: "hard", mode: "none", colorless: false, mystery: true } as const;
    const mine = generateRuleBoard({ ...options, count: "mine", rules: ["groups"] });
    if (!mine || !("layout" in mine)) throw Error("missing mine puzzle");
    const { puzzle: { initial, solution }, rule } = mine;
    expect(checkMines(4, initial, [], "none").models.length).toBe(2);
    const moves = ruleMoves(4, initial, [], rule, initial);
    expect(moves.mines.size).toBeGreaterThan(0);
    for (const i of moves.mines) expect(solution[i]).toBe("mine");
    for (const i of moves.safe) expect(solution[i]).not.toBe("mine");

    const board = generateRuleBoard({ ...options, count: 3, rules: ["equal", "none", "none"] });
    if (!board || "layout" in board) throw Error("missing color puzzle");
    expect(matchesColorDifficulty(board, board.difficulty)).toBe(true);
    expect(search(board.initial, colorConstraints({ ...board, rules: [] }), 512).models.length).toBe(2);
    const game = startColorGame(board, board.difficulty);
    const hint = requestColorHint(game).hint!;
    expect(playColor({ ...game, selected: board.solution[hint.cell] }, hint.cell, false).domains[hint.cell]).toBe(1 << board.solution[hint.cell]);
    const mixed = generateRuleBoard({ ...options, count: 3, rules: ["cover", "equal", "short"], mode: "longest" });
    if (!mixed || "layout" in mixed) throw Error("missing mixed puzzle");
    expect(matchesColorDifficulty(mixed, mixed.difficulty)).toBe(true);
    expect(lineImpact(mixed)).toBeGreaterThanOrEqual(4);
    expect(generateRuleBoard({ ...options, count: 2, rules: ["none","none"] }, 0)).toBeNull();
  } finally {
    mock.mockRestore();
  }
});
