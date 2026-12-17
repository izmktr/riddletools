import { render, screen } from "@testing-library/react";
import { startColorGame } from "./color-game";
import { HintGuide } from "./hint-guide";
import { colorReasons, mineReasons } from "./hint-reasons";
import type { Game } from "./saved-game";
import { decodePuzzle } from "./solver";

function colors() {
  return startColorGame({
    size: 4, count: 3, solution: [], initial: Array(16).fill(7),
    numbers: Array(16).fill(null), lines: [], mystery: [],
  }, "easy");
}

test("横隣を使う場合に対象色と隣の確定色を示し、無関係な配置ルールを省く", () => {
  const game = colors();
  game.domains = [4, ...Array(15).fill(7)];
  game.puzzle.rules = ["none", "knight", "horizontal"];
  game.hint = { cell: 1, mask: 1 };
  const reasons = colorReasons(game)!;
  expect(reasons).toEqual({ target: 1, numbers: [], marks: [0], rules: [2], lines: [] });
  render(<HintGuide game={game} reasons={reasons} />);
  expect(screen.getByLabelText("ヒントの根拠")).toHaveTextContent("緑の横隣（左右どちらかに赤）");
  expect(screen.getByText(/1行1列の緑/)).toBeVisible();
});

test("2色の否定を組み合わせた確定には数字と行列の両方が必要", () => {
  const game = colors();
  game.domains = [7, 1, ...Array(14).fill(7)];
  game.puzzle.numbers = [null, 0, ...Array(14).fill(null)];
  game.puzzle.lines = [{ axis: "column", index: 0, mode: "count", color: 1, value: 0 }];
  game.hint = { cell: 0, mask: 4 };
  expect(colorReasons(game)).toMatchObject({ numbers: [1], lines: [0] });
  game.hint = { cell: 0, mask: 6 };
  expect(colorReasons(game)).toMatchObject({ numbers: [1], lines: [] });
});

test("行の地雷数と旗から確定でき、離れた旗は根拠に含めない", () => {
  const puzzle = decodePuzzle(4, "*..............*");
  const game: Game = {
    layout: "*..............*", orientation: { rotations: 0, flip: false }, puzzle,
    difficulty: "easy", visible: ["mine", ...Array(14).fill(null), "mine"],
    lineClues: [{ axis: "row", index: 0, mode: "count", value: 1 }],
    hint: { cell: 1, mode: "open" }, hints: 1, misses: 0, mistake: null,
  };
  expect(mineReasons(game)).toEqual({ target: 1, numbers: [], marks: [0], lines: [0], rules: [] });
});
