import { fireEvent, render, screen, within } from "@testing-library/react";
import MinesweeperPage from "./page";

function coveredCell(row: number, col: number) {
  return screen.getByRole("button", { name: `${row}行${col}列: 未開封` });
}

test("未確定の安全マスと地雷を未開封のままにし、ミス後も確定したマスで続行できる", () => {
  render(<MinesweeperPage />);

  fireEvent.click(coveredCell(4, 4));
  expect(coveredCell(4, 4)).toBeEnabled();
  expect(screen.getByRole("status")).toHaveTextContent("ミス: 1回");

  fireEvent.contextMenu(coveredCell(3, 1));
  expect(coveredCell(3, 1)).toBeEnabled();
  expect(screen.getByRole("status")).toHaveTextContent("ミス: 2回");

  fireEvent.click(coveredCell(1, 2));
  expect(screen.getByRole("button", { name: "1行2列: 1" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "旗を立てる" }));
  fireEvent.click(coveredCell(1, 3));
  expect(screen.getByRole("button", { name: "1行3列: 地雷" })).toBeDisabled();
  expect(screen.getByText("ミス: 2回")).toBeInTheDocument();
});

test("数字のダブルクリックでその1マスから確定する周囲だけを開くか旗を立てる", () => {
  render(<MinesweeperPage />);

  const zero = screen.getByRole("button", { name: "1行1列: 0" });
  fireEvent.click(zero, { detail: 1 });
  expect(coveredCell(1, 2)).toBeEnabled();
  fireEvent.doubleClick(zero);
  expect(screen.getByRole("button", { name: "1行2列: 1" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "2行1列: 2" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "2行2列: 3" })).toBeInTheDocument();
  expect(coveredCell(1, 3)).toBeEnabled();

  fireEvent.doubleClick(screen.getByRole("button", { name: "4行1列: 2" }));
  expect(coveredCell(3, 1)).toBeEnabled();
  expect(coveredCell(4, 2)).toBeEnabled();

  fireEvent.doubleClick(screen.getByRole("button", { name: "1行4列: 2" }));
  expect(screen.getByRole("button", { name: "1行3列: 地雷" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "2行4列: 地雷" })).toBeDisabled();
  fireEvent.contextMenu(coveredCell(3, 1));
  fireEvent.contextMenu(coveredCell(3, 2));
  fireEvent.doubleClick(screen.getByRole("button", { name: "4行1列: 2" }));
  expect(screen.getByRole("button", { name: "4行2列: 2" })).toBeInTheDocument();
  expect(coveredCell(3, 3)).toBeEnabled();
  expect(screen.getByText("ミス: 0回")).toBeInTheDocument();
});

test("安全なマスをすべて開くとクリアし、サイズと難易度を変えて再開できる", () => {
  render(<MinesweeperPage />);

  for (const [row, col] of [[1, 2], [2, 1], [2, 2]]) fireEvent.click(coveredCell(row, col));
  for (const [row, col] of [[1, 3], [2, 4], [3, 1], [3, 2]]) fireEvent.contextMenu(coveredCell(row, col));
  for (const [row, col] of [[3, 3], [4, 2], [3, 4], [4, 4]]) fireEvent.click(coveredCell(row, col));
  expect(screen.getByRole("status")).toHaveTextContent("クリア！");
  expect(screen.getByRole("button", { name: "ヒント" })).toBeDisabled();

  fireEvent.change(screen.getByLabelText("盤面サイズ"), { target: { value: "8" } });
  fireEvent.change(screen.getByLabelText("難易度"), { target: { value: "hard" } });
  fireEvent.click(screen.getByRole("button", { name: "新しい盤面" }));
  expect(within(screen.getByRole("group", { name: "マインスイーパーの盤面" })).getAllByRole("button")).toHaveLength(64);
  expect(screen.getByText("8×8・難しい")).toBeInTheDocument();
  expect(screen.queryByText(/クリア！/)).not.toBeInTheDocument();
});

test("ヒントは確定マスを表示してから実行し、開封も旗も各段階で1回と数える", () => {
  render(<MinesweeperPage />);
  const hint = screen.getByRole("button", { name: "ヒント" });

  fireEvent.click(hint);
  expect(screen.getByRole("button", { name: "1行2列: 未開封（ヒント：開く）" })).toBeEnabled();
  expect(screen.getByText("ヒント: 1回")).toBeInTheDocument();

  fireEvent.click(hint);
  expect(screen.getByRole("button", { name: "1行2列: 1" })).toBeInTheDocument();
  expect(screen.getByText("ヒント: 2回")).toBeInTheDocument();

  fireEvent.click(hint);
  expect(screen.getByRole("button", { name: "1行3列: 未開封（ヒント：旗を立てる）" })).toBeEnabled();
  expect(screen.getByText("ヒント: 3回")).toBeInTheDocument();

  fireEvent.click(hint);
  expect(screen.getByRole("button", { name: "1行3列: 地雷" })).toBeDisabled();
  expect(screen.getByText("ヒント: 4回")).toBeInTheDocument();
  expect(screen.getByText("ミス: 0回")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "新しい盤面" }));
  expect(screen.getByText("ヒント: 0回")).toBeInTheDocument();
});

test("ヒント表示後に手動で盤面を進めると、次のヒントは実行ではなく表示になる", () => {
  render(<MinesweeperPage />);
  const hint = screen.getByRole("button", { name: "ヒント" });

  fireEvent.click(hint);
  fireEvent.click(screen.getByRole("button", { name: "1行2列: 未開封（ヒント：開く）" }));
  fireEvent.click(hint);

  expect(screen.getByRole("button", { name: "1行3列: 未開封（ヒント：旗を立てる）" })).toBeEnabled();
  expect(screen.getByText("ヒント: 2回")).toBeInTheDocument();
});

test("追加オプションは閉じた状態で選択済みの項目だけを表示し、新しい盤面に適用する", () => {
  render(<MinesweeperPage />);
  const options = screen.getByRole("button", { name: "追加オプション" });
  const newBoard = screen.getByRole("button", { name: "新しい盤面" });
  const board = within(screen.getByRole("group", { name: "マインスイーパーの盤面" }));
  const mysteryClues = () => board.queryAllByRole("button", { name: /？（数字不明）/ });

  expect(options).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  expect(screen.queryByText("？マス", { selector: "span" })).not.toBeInTheDocument();

  fireEvent.click(options);
  fireEvent.click(screen.getByRole("checkbox", { name: "？マス" }));
  fireEvent.click(options);
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  expect(screen.getByText("？マス", { selector: "span" })).toBeVisible();
  expect(mysteryClues()).toHaveLength(0);

  fireEvent.change(screen.getByLabelText("難易度"), { target: { value: "normal" } });
  const random = jest.spyOn(Math, "random").mockReturnValue(0);
  try {
    fireEvent.click(newBoard);
  } finally {
    random.mockRestore();
  }
  expect(screen.getByText("4×4・普通・？マスあり")).toBeInTheDocument();
  expect(mysteryClues()).toHaveLength(0);

  const hint = screen.getByRole("button", { name: "ヒント" });
  for (let turn = 0; turn < 16 && !hint.hasAttribute("disabled"); turn++) {
    fireEvent.click(hint);
    fireEvent.click(hint);
  }
  expect(screen.getByRole("status")).toHaveTextContent("クリア！");
  expect(mysteryClues().length).toBeGreaterThan(2);
  expect(screen.getByText("ミス: 0回")).toBeInTheDocument();

  fireEvent.click(options);
  expect(screen.getByRole("checkbox", { name: "？マス" })).toBeChecked();
  fireEvent.click(screen.getByRole("checkbox", { name: "？マス" }));
  fireEvent.click(options);
  fireEvent.click(newBoard);
  expect(screen.queryByText("？マス", { selector: "span" })).not.toBeInTheDocument();
  expect(mysteryClues()).toHaveLength(0);
});

test("行列を有効にすると一部の行・列に数字が表示され、ダブルクリックで確定した行だけを開く", () => {
  render(<MinesweeperPage />);
  const options = screen.getByRole("button", { name: "追加オプション" });
  fireEvent.click(options);
  fireEvent.change(screen.getByLabelText("行列"), { target: { value: "count" } });
  fireEvent.click(options);
  expect(screen.getByText("行列: 数")).toBeVisible();
  expect(screen.queryByRole("button", { name: /行の数:/ })).not.toBeInTheDocument();

  const random = jest.spyOn(Math, "random").mockReturnValueOnce(0).mockReturnValueOnce(0).mockReturnValueOnce(0.9);
  try {
    fireEvent.click(screen.getByRole("button", { name: "新しい盤面" }));
  } finally {
    random.mockRestore();
  }
  const row = screen.getByRole("button", { name: "3行の数: 0" });
  expect(screen.getAllByRole("button", { name: /行の数:/ })).toHaveLength(2);
  expect(screen.getAllByRole("button", { name: /列の数:/ })).toHaveLength(2);
  expect(screen.getByRole("button", { name: "1列の数: 0" })).toBeVisible();
  fireEvent.click(row, { detail: 1 });
  expect(coveredCell(3, 1)).toBeEnabled();
  fireEvent.doubleClick(row);
  expect(screen.queryByRole("button", { name: /^3行\d列: 未開封/ })).not.toBeInTheDocument();
  expect(coveredCell(4, 1)).toBeEnabled();
  expect(screen.getByText("ミス: 0回")).toBeInTheDocument();
});

test("8×8では数字を表示する行と列がそれぞれ3〜5本になる", () => {
  render(<MinesweeperPage />);
  fireEvent.click(screen.getByRole("button", { name: "追加オプション" }));
  fireEvent.change(screen.getByRole("combobox", { name: "盤面サイズ" }), { target: { value: "8" } });
  fireEvent.change(screen.getByRole("combobox", { name: "行列" }), { target: { value: "blocks" } });
  expect(screen.getByText(/行・列それぞれ3〜5本/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "新しい盤面" }));
  for (const axis of ["行", "列"]) {
    const clues = screen.getAllByRole("button", { name: new RegExp(`^\\d${axis}のブロック:`) });
    expect(clues.length).toBeGreaterThanOrEqual(3);
    expect(clues.length).toBeLessThanOrEqual(5);
  }
});
