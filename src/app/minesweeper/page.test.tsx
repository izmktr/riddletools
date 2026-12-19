import { generator } from "./color-generator";
import { createColorWorker } from "./color-worker-client";
import { chooseColorPuzzle } from "./color-puzzles";

jest.mock("./color-worker-client", () => ({
  createColorWorker: jest.fn(() => { throw new Error("No worker in jsdom"); }),
}));

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import MinesweeperPage from "./page";
import { gameCookieName, gameStorageKey } from "./saved-game";

const cookiePath = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/minesweeper`;

beforeAll(() => {
  window.history.replaceState(null, "", `${cookiePath}/`);
});

afterEach(() => {
  window.localStorage.removeItem(gameStorageKey);
  document.cookie = `${gameCookieName}=; Path=${cookiePath}; Max-Age=0`;
});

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

test("ヒントは操作を明かさずに確定マスを表示してから実行し、各段階で1回と数える", () => {
  render(<MinesweeperPage />);
  const hint = screen.getByRole("button", { name: "ヒント" });
  const status = "次の一手のマスをハイライトしました。もう一度ヒントを押すと実行します。";

  fireEvent.click(hint);
  expect(screen.getByRole("button", { name: "1行2列: 未開封（ヒント）" })).toBeEnabled();
  expect(screen.getByRole("status").textContent).toBe(status);
  expect(screen.getByText("ヒント: 1回")).toBeInTheDocument();
  expect(screen.getByLabelText("ヒントの根拠")).toHaveTextContent("1行1列の「0」");
  expect(screen.getByRole("button", { name: "1行1列: 0" })).toHaveClass("outline-sky-500");

  fireEvent.click(hint);
  expect(screen.getByRole("button", { name: "1行2列: 1" })).toBeInTheDocument();
  expect(screen.getByText("ヒント: 2回")).toBeInTheDocument();
  expect(screen.queryByLabelText("ヒントの根拠")).toBeNull();
  expect(screen.getByRole("button", { name: "1行1列: 0" })).not.toHaveClass("outline-sky-500");

  fireEvent.click(hint);
  expect(screen.getByRole("button", { name: "1行3列: 未開封（ヒント）" })).toBeEnabled();
  expect(screen.getByRole("status").textContent).toBe(status);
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
  fireEvent.click(screen.getByRole("button", { name: "1行2列: 未開封（ヒント）" }));
  fireEvent.click(hint);

  expect(screen.getByRole("button", { name: "1行3列: 未開封（ヒント）" })).toBeEnabled();
  expect(screen.getByText("ヒント: 2回")).toBeInTheDocument();
});

test("新しい盤面を作ると追加ルールを閉じ、適用した項目だけを表示する", () => {
  render(<MinesweeperPage />);
  const rules = screen.getByRole("button", { name: "追加ルール" });
  const newBoard = screen.getByRole("button", { name: "新しい盤面" });
  const board = within(screen.getByRole("group", { name: "マインスイーパーの盤面" }));
  const mysteryClues = () => board.queryAllByRole("button", { name: /？（数字不明）/ });

  expect(rules).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  expect(screen.queryByText("？マス", { selector: "span" })).not.toBeInTheDocument();

  fireEvent.click(rules);
  fireEvent.click(screen.getByRole("checkbox", { name: "？マス" }));
  expect(mysteryClues()).toHaveLength(0);

  fireEvent.change(screen.getByLabelText("難易度"), { target: { value: "normal" } });
  const random = jest.spyOn(Math, "random").mockReturnValue(0);
  try {
    fireEvent.click(newBoard);
  } finally {
    random.mockRestore();
  }
  expect(rules).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  expect(screen.getByText("？マス", { selector: "span" })).toBeVisible();
  expect(screen.getByText("4×4・普通・？マスあり")).toBeInTheDocument();
  expect(mysteryClues()).toHaveLength(0);

  const hint = screen.getByRole("button", { name: "ヒント" });
  for (let turn = 0; turn < 16 && !hint.hasAttribute("disabled"); turn++) {
    fireEvent.click(hint);
    fireEvent.click(hint);
  }
  expect(screen.getByRole("status")).toHaveTextContent("クリア！");
  expect(mysteryClues().length).toBeGreaterThan(2);
  expect(mysteryClues()[0]).toHaveClass("bg-white");
  expect(screen.getByText("ミス: 0回")).toBeInTheDocument();

  fireEvent.click(rules);
  expect(screen.getByRole("checkbox", { name: "？マス" })).toBeChecked();
  fireEvent.click(screen.getByRole("checkbox", { name: "？マス" }));
  fireEvent.click(rules);
  fireEvent.click(newBoard);
  expect(screen.queryByText("？マス", { selector: "span" })).not.toBeInTheDocument();
  expect(mysteryClues()).toHaveLength(0);
});

test("不要な数字を隠す設定は旗付きのマスも公開済みとして数え、途中の盤面と一緒に復元される", () => {
  const { unmount } = render(<MinesweeperPage />);
  fireEvent.click(screen.getByRole("button", { name: "オプション" }));
  const setting = () => screen.getByRole("checkbox", { name: "必要のないヒントを消す" });
  expect(setting()).not.toBeChecked();
  fireEvent.click(setting());

  const zero = screen.getByRole("button", { name: "1行1列: 0" });
  fireEvent.doubleClick(zero);
  expect(screen.getByRole("button", { name: "1行1列: 開封済み" })).toBeEmptyDOMElement();
  fireEvent.contextMenu(coveredCell(1, 3));
  expect(screen.getByRole("button", { name: "1行4列: 2" })).toHaveTextContent("2");
  fireEvent.contextMenu(coveredCell(2, 4));
  expect(screen.getByRole("button", { name: "1行4列: 開封済み" })).toBeEmptyDOMElement();
  expect(screen.getByRole("button", { name: "2行4列: 地雷" })).toHaveTextContent("⚑");

  unmount();
  render(<MinesweeperPage />);
  expect(screen.getByRole("button", { name: "1行4列: 開封済み" })).toBeEmptyDOMElement();
  fireEvent.click(screen.getByRole("button", { name: "オプション" }));
  expect(setting()).toBeChecked();
  fireEvent.click(setting());
  expect(screen.getByRole("button", { name: "1行4列: 2" })).toHaveTextContent("2");
  expect(screen.getByRole("button", { name: "2行4列: 地雷" })).toHaveTextContent("⚑");
});

test("？を常に空欄にする設定は保存され、不要なヒントだけを消すと未確定の周囲にある？は残る", () => {
  const { unmount } = render(<MinesweeperPage />);
  fireEvent.click(screen.getByRole("button", { name: "追加ルール" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "？マス" }));
  const random = jest.spyOn(Math, "random").mockReturnValue(0);
  try {
    fireEvent.click(screen.getByRole("button", { name: "新しい盤面" }));
  } finally {
    random.mockRestore();
  }

  const openOptions = () => fireEvent.click(screen.getByRole("button", { name: "オプション" }));
  const blankMystery = () => screen.getByRole("checkbox", { name: "？を空欄にする" });
  const firstMystery = () => screen.getByRole("button", { name: "1行1列: ？（数字不明）" });
  openOptions();
  expect(blankMystery()).not.toBeChecked();
  expect(firstMystery()).toHaveTextContent("？");
  fireEvent.click(blankMystery());
  expect(screen.getByRole("button", { name: "1行1列: 開封済み" })).toBeEmptyDOMElement();
  expect(coveredCell(1, 2)).toBeEnabled();
  expect(screen.getByRole("button", { name: "2行2列: 3" })).toHaveTextContent("3");

  unmount();
  render(<MinesweeperPage />);
  expect(screen.getByRole("button", { name: "1行1列: 開封済み" })).toBeEmptyDOMElement();
  openOptions();
  expect(blankMystery()).toBeChecked();
  fireEvent.click(blankMystery());
  const hideCompletedClues = screen.getByRole("checkbox", { name: "必要のないヒントを消す" });
  fireEvent.click(hideCompletedClues);
  for (const [row, col] of [[3, 2], [3, 4], [4, 2]]) fireEvent.click(coveredCell(row, col));
  expect(firstMystery()).toHaveTextContent("？");
  expect(screen.getByRole("button", { name: "4行1列: 開封済み" })).toBeEmptyDOMElement();
  expect(screen.getByRole("button", { name: "ヒント" })).toBeEnabled();

  fireEvent.click(hideCompletedClues);
  expect(screen.getByRole("button", { name: "4行1列: ？（数字不明）" })).toHaveTextContent("？");
});

test("行列を有効にすると一部の行・列に数字が表示され、ダブルクリックで確定した行だけを開く", () => {
  render(<MinesweeperPage />);
  const rules = screen.getByRole("button", { name: "追加ルール" });
  fireEvent.click(rules);
  fireEvent.change(screen.getByLabelText("行列"), { target: { value: "count" } });
  fireEvent.click(rules);
  expect(screen.getByText("行列: 数")).toBeVisible();
  expect(screen.queryByRole("button", { name: /行の数:/ })).not.toBeInTheDocument();

  const random = jest.spyOn(Math, "random").mockReturnValueOnce(0).mockReturnValueOnce(0).mockReturnValueOnce(0.9);
  try {
    fireEvent.click(screen.getByRole("button", { name: "新しい盤面" }));
  } finally {
    random.mockRestore();
  }
  const row = screen.getByRole("button", { name: "3行の数: 0" });
  expect(row.querySelector("svg")).toBeNull();
  expect(screen.getAllByRole("button", { name: /行の数:/ })).toHaveLength(2);
  expect(screen.getAllByRole("button", { name: /列の数:/ })).toHaveLength(2);
  const column = screen.getByRole("button", { name: "1列の数: 0" });
  expect(column).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "オプション" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "必要のないヒントを消す" }));
  fireEvent.click(row, { detail: 1 });
  expect(coveredCell(3, 1)).toBeEnabled();
  fireEvent.doubleClick(row);
  expect(screen.queryByRole("button", { name: /^3行\d列: 未開封/ })).not.toBeInTheDocument();
  expect(coveredCell(4, 1)).toBeEnabled();
  expect(screen.getByRole("button", { name: "3行の数: 確定済み" })).toBeEmptyDOMElement();
  expect(column).toHaveTextContent("0");
  fireEvent.doubleClick(column);
  expect(screen.getByRole("button", { name: "1列の数: 確定済み" })).toBeEmptyDOMElement();
  expect(coveredCell(4, 4)).toBeEnabled();
  expect(screen.getByText("ミス: 0回")).toBeInTheDocument();
});

test("行列の選択とカラーモードに合わせて説明と見本が切り替わる", () => {
  render(<MinesweeperPage />);
  fireEvent.click(screen.getByRole("button", { name: "追加ルール" }));
  const line = screen.getByLabelText("行列");
  const change = (value: string) => fireEvent.change(line, { target: { value } });
  const help = document.getElementById("minesweeper-line-help")!;
  expect(line).toHaveAccessibleDescription("行・列のヒントを表示しません。");
  change("count");
  expect(line).toHaveAccessibleDescription(/地雷の個数/);
  expect(help.querySelectorAll("svg")).toHaveLength(0);
  change("blocks");
  expect(line).toHaveAccessibleDescription(/連続する地雷の塊/);
  expect(help.querySelectorAll("svg")).toHaveLength(1);
  fireEvent.change(screen.getByLabelText("カラーモード"), { target: { value: "3" } });
  expect(line).toHaveAccessibleDescription(/同じ色が連続する塊/);
  change("longest");
  expect(line).toHaveAccessibleDescription(/同じ色が連続する最大のマス数/);
  expect(help.querySelectorAll("svg")).toHaveLength(2);
  change("none");
  expect(help).not.toHaveTextContent("最大");
  expect(help.querySelectorAll("svg")).toHaveLength(0);
});

test("8×8では数字を表示する行と列がそれぞれ3〜5本になる", () => {
  render(<MinesweeperPage />);
  fireEvent.click(screen.getByRole("button", { name: "追加ルール" }));
  fireEvent.change(screen.getByRole("combobox", { name: "盤面サイズ" }), { target: { value: "8" } });
  fireEvent.change(screen.getByRole("combobox", { name: "行列" }), { target: { value: "blocks" } });
  expect(screen.getByText(/行・列それぞれ3〜5本/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "新しい盤面" }));
  for (const axis of ["行", "列"]) {
    const clues = screen.getAllByRole("button", { name: new RegExp(`^\\d${axis}のブロック:`) });
    expect(clues.length).toBeGreaterThanOrEqual(3);
    expect(clues.length).toBeLessThanOrEqual(5);
    for (const clue of clues) expect(clue.querySelector("path")).toHaveAttribute("d", "M7 3H2V21H7 M17 3H22V21H17");
  }
});

test.each(["mine", "3"])("最大長は行で左右、列で上下に線を付ける（%s）", mode => {
  render(<MinesweeperPage />);
  fireEvent.click(screen.getByRole("button", { name: "追加ルール" }));
  fireEvent.change(screen.getByLabelText("カラーモード"), { target: { value: mode } });
  fireEvent.change(screen.getByLabelText("行列"), { target: { value: "longest" } });
  fireEvent.click(screen.getByRole("button", { name: "新しい盤面" }));
  const row = screen.getAllByRole("button", { name: /行の最大長:/ })[0];
  const column = screen.getAllByRole("button", { name: /列の最大長:/ })[0];
  expect(row.querySelector("path")).toHaveAttribute("d", "M3 4V20 M21 4V20");
  expect(column.querySelector("path")).toHaveAttribute("d", "M4 3H20 M4 21H20");
  expect(row).toHaveTextContent(/^\d$/);
  expect(column).toHaveTextContent(/^\d$/);
});

test("再読み込みで盤面の向きと進捗、次の盤面の設定、表示中のヒントを復元する", () => {
  const { unmount } = render(<MinesweeperPage />);
  const rules = screen.getByRole("button", { name: "追加ルール" });
  fireEvent.click(rules);
  fireEvent.change(screen.getByLabelText("盤面サイズ"), { target: { value: "8" } });
  fireEvent.change(screen.getByLabelText("難易度"), { target: { value: "normal" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "？マス" }));
  fireEvent.change(screen.getByLabelText("行列"), { target: { value: "blocks" } });
  const random = jest.spyOn(Math, "random").mockReturnValueOnce(0).mockReturnValueOnce(0.3).mockReturnValueOnce(0.1);
  try {
    fireEvent.click(screen.getByRole("button", { name: "新しい盤面" }));
  } finally {
    random.mockRestore();
  }

  fireEvent.click(screen.getByRole("button", { name: "旗を立てる" }));
  fireEvent.click(coveredCell(1, 5));
  const hint = screen.getByRole("button", { name: "ヒント" });
  fireEvent.click(hint);
  fireEvent.click(hint);
  fireEvent.click(hint);
  fireEvent.click(coveredCell(2, 3));
  expect(screen.getByRole("button", { name: "1行5列: 地雷" })).toBeVisible();
  expect(screen.getByRole("button", { name: "1行8列: ？（数字不明）" })).toBeVisible();
  expect(screen.getByRole("button", { name: "2行2列: 未開封（ヒント）" })).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("地雷と確定していないマスです。ミス: 1回");

  fireEvent.change(screen.getByLabelText("盤面サイズ"), { target: { value: "5" } });
  fireEvent.change(screen.getByLabelText("難易度"), { target: { value: "hard" } });
  fireEvent.click(rules);
  fireEvent.change(screen.getByLabelText("行列"), { target: { value: "longest" } });
  const boardLabels = () => within(screen.getByRole("group", { name: "マインスイーパーの盤面" }))
    .getAllByRole("button").map((button) => button.getAttribute("aria-label"));
  const before = boardLabels();

  unmount();
  render(<MinesweeperPage />);

  expect(boardLabels()).toEqual(before);
  expect(screen.getByText("8×8・普通・？マスあり")).toBeVisible();
  expect(screen.getByRole("combobox", { name: "盤面サイズ" })).toHaveValue("5");
  expect(screen.getByRole("combobox", { name: "難易度" })).toHaveValue("hard");
  expect(screen.getByRole("button", { name: "追加ルール" })).toHaveAttribute("aria-expanded", "false");
  expect(screen.getByText("？マス", { selector: "span" })).toBeVisible();
  expect(screen.getByText("行列: 最大長")).toBeVisible();
  expect(screen.getByRole("button", { name: "旗を立てる" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("status")).toHaveTextContent("地雷と確定していないマスです。ミス: 1回");
  expect(screen.getByText("ヒント: 3回")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "ヒント" }));
  expect(screen.getByRole("button", { name: "2行2列: ？（数字不明）" })).toBeVisible();
  expect(screen.getByText("ヒント: 4回")).toBeVisible();
});

test.each(["%ZZ", encodeURIComponent(JSON.stringify({ version: 1, mode: "open", settings: null }))])(
  "破損したCookieでは初期盤面を表示し、新しい進捗は保存できる (%s)",
  (value) => {
    document.cookie = `${gameCookieName}=${value}; Path=${cookiePath}`;
    const { unmount } = render(<MinesweeperPage />);
    expect(screen.getByRole("alert")).toHaveTextContent("保存していた状態を復元できなかった");
    fireEvent.click(coveredCell(1, 2));
    unmount();

    render(<MinesweeperPage />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "1行2列: 1" })).toBeVisible();
  },
);

function putLegacySave() {
  // Version 1 predates color mode and the placement settings.
  const legacy = {
    version: 1, mode: "open",
    settings: { size: 6, difficulty: "normal", lineMode: "none", mysteryCells: false },
    game: {
      size: 4, layout: "o.*o..o***..o...", difficulty: "easy", lineMode: "none",
      rotations: 0, flip: false, progress: "oo.o..o.....o...", misses: 2, hints: 0, mistake: null, hint: null,
    },
  };
  document.cookie = `${gameCookieName}=${encodeURIComponent(JSON.stringify(legacy))}; Path=${cookiePath}`;
}

test("破損したlocalStorageを旧Cookieから復元し、次回は古いCookieより新しい進捗を優先する", () => {
  localStorage.setItem(gameStorageKey, "{");
  putLegacySave();
  const { unmount } = render(<MinesweeperPage />);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByLabelText("盤面サイズ")).toHaveValue("6");
  expect(screen.getByRole("button", { name: "1行2列: 1" })).toBeVisible();
  expect(screen.getByText("ミス: 2回")).toBeVisible();
  expect(document.cookie).not.toContain(`${gameCookieName}=`);
  fireEvent.change(screen.getByLabelText("盤面サイズ"), { target: { value: "7" } });
  unmount();
  putLegacySave();
  render(<MinesweeperPage />);
  expect(screen.getByLabelText("盤面サイズ")).toHaveValue("7");
});

test.each(["quota", "ignored"])("移行の書き込み失敗時はCookieを残し、次の操作で再試行する (%s)", reason => {
  putLegacySave();
  const write = jest.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
    if (reason === "quota") throw new DOMException("full", "QuotaExceededError");
  });
  try {
    render(<MinesweeperPage />);
    expect(screen.getByText("ミス: 2回")).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent("盤面や設定を保存できません");
    expect(document.cookie).toContain(`${gameCookieName}=`);
    fireEvent.change(screen.getByLabelText("盤面サイズ"), { target: { value: "7" } });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(JSON.parse(localStorage.getItem(gameStorageKey)!).settings.size).toBe(7);
    expect(document.cookie).not.toContain(`${gameCookieName}=`);
  } finally {
    write.mockRestore();
  }
});

test("localStorageの読み込みを拒否されてもCookieの盤面を残して遊べる", () => {
  putLegacySave();
  const read = jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new DOMException("blocked", "SecurityError");
  });
  try {
    render(<MinesweeperPage />);
    expect(screen.getByRole("alert")).toHaveTextContent("盤面や設定を保存できません");
    expect(screen.getByText("ミス: 2回")).toBeVisible();
    fireEvent.click(coveredCell(4, 4));
    expect(screen.getByText("ミス: 3回")).toBeVisible();
    expect(document.cookie).toContain(`${gameCookieName}=`);
  } finally {
    read.mockRestore();
  }
});

test("Cookieが拒否されてもlocalStorageで進捗を保存できる", () => {
  const cookie = jest.spyOn(document, "cookie", "get").mockImplementation(() => {
    throw new DOMException("blocked", "SecurityError");
  });
  try {
    const { unmount } = render(<MinesweeperPage />);
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(coveredCell(1, 2));
    unmount();
    render(<MinesweeperPage />);
    expect(screen.getByRole("button", { name: "1行2列: 1" })).toBeVisible();
  } finally {
    cookie.mockRestore();
  }
});

function startColorBoard(count: 2 | 3 | 4, colorless = false) {
  fireEvent.click(screen.getByRole("button", { name: "追加ルール" }));
  fireEvent.change(screen.getByLabelText("カラーモード"), { target: { value: String(count) } });
  if (colorless) fireEvent.click(screen.getByRole("checkbox", { name: "無色マスを加える" }));
  fireEvent.change(screen.getByLabelText("行列"), { target: { value: "count" } });
  makeColorBoard(count === 2 ? 0.97 : 0.96);
}

function makeColorBoard(sample = 0.99) {
  const random = jest.spyOn(Math, "random").mockReturnValue(sample);
  try {
    fireEvent.click(screen.getByRole("button", { name: "新しい盤面" }));
  } finally {
    random.mockRestore();
  }
}

describe("タッチ操作での色の除外", () => {
  const get = (name: string) => screen.getByRole("button", { name });
  function tap(name: string, pointerType = "touch") {
    const button = get(name);
    const down = new Event("pointerdown", { bubbles: true });
    Object.defineProperty(down, "pointerType", { value: pointerType });
    fireEvent(button, down);
    fireEvent.click(button, { detail: 1 });
  }
  const wait = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });

  test("未確定の数字をダブルタップしても塗りやミスが発生せず、単発タップでは塗る", () => {
    render(<MinesweeperPage />);
    startColorBoard(3, true);
    tap("緑");
    tap("1行2列: 無色、3");
    wait(150);
    tap("1行2列: 無色、3");
    wait(300);
    expect(get("1行2列: 無色、3、緑×")).toBeVisible();
    expect(screen.getByText("ミス: 0回")).toBeVisible();
    tap("赤");
    tap("1行2列: 無色、3、緑×");
    expect(get("1行2列: 無色、3、緑×")).toBeVisible();
    wait(250);
    expect(get("1行2列: 赤、3")).toBeVisible();
  });

  test("色を再タップすると連続で即時除外でき、再タップや色の変更で解除される", () => {
    render(<MinesweeperPage />);
    startColorBoard(3, true);
    tap("緑");
    tap("緑");
    expect(screen.getByText("緑× 連続否定モード")).toBeVisible();
    tap("1行1列: 無色");
    tap("1行2列: 無色、3");
    expect(get("1行1列: 無色、緑×")).toBeVisible();
    expect(get("1行2列: 無色、3、緑×")).toBeVisible();
    tap("緑");
    expect(screen.queryByText(/緑× 連続否定モード/)).toBeNull();
    tap("緑");
    tap("赤");
    expect(screen.queryByText(/× 連続否定モード/)).toBeNull();
    tap("1行1列: 無色、緑×");
    tap("1行2列: 無色、3、緑×");
    wait(300);
    expect(get("1行1列: 赤")).toBeVisible();
    expect(get("1行2列: 赤、3")).toBeVisible();
  });

  test("マウスでは選択色を繰り返し押しても左クリックで即座に塗れる", () => {
    render(<MinesweeperPage />);
    startColorBoard(3, true);
    tap("赤", "mouse");
    tap("赤", "mouse");
    tap("1行1列: 無色", "mouse");
    expect(get("1行1列: 赤")).toBeVisible();
    expect(screen.queryByText(/× 連続否定モード/)).toBeNull();
  });

  test("行列のダブルタップで一括確定し、新しい盤面に保留中の塗りを持ち越さない", () => {
    render(<MinesweeperPage />);
    startColorBoard(2);
    tap("4行の赤の数: 4");
    tap("4行の赤の数: 4");
    expect(get("4行1列: 赤")).toBeVisible();
    tap("2行1列: 無色");
    makeColorBoard(0.97);
    wait(300);
    expect(get("2行1列: 無色")).toBeVisible();
    expect(screen.getByText("ミス: 0回")).toBeVisible();
  });
});

test("確定したマスは同じ色でも右クリックとShiftクリックでミスにならない", () => {
  render(<MinesweeperPage />);
  startColorBoard(3, true);
  const red = screen.getAllByRole("button", { name: /^\d行\d列: 赤/ })[0];
  const selected = screen.getByRole("button", { name: "赤" });
  fireEvent.click(red);
  fireEvent.contextMenu(red);
  fireEvent.click(red, { shiftKey: true });
  expect(screen.getByText("ミス: 0回")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "青" }));
  fireEvent.contextMenu(red);
  expect(selected).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByText("ミス: 0回")).toBeVisible();
});

test("色付きマスで操作色を選べ、除外があと1色になると無色マスを自動で塗る", () => {
  render(<MinesweeperPage />);
  startColorBoard(3, true);
  expect(screen.getByRole("button", { name: "追加ルール" })).toHaveAttribute("aria-expanded", "false");
  const get = (name: string | RegExp) => screen.getByRole("button", { name });

  fireEvent.doubleClick(get("2列の青の数: 2"));
  expect(get("1行2列: 無色、3")).toBeVisible();
  fireEvent.click(screen.getAllByRole("button", { name: /^\d行\d列: 赤/ })[0]);
  expect(get("赤")).toHaveAttribute("aria-pressed", "true");
  fireEvent.contextMenu(get("1行2列: 無色、3"));
  expect(get("1行2列: 無色、3")).toBeVisible();
  expect(screen.getByText("ミス: 1回")).toBeVisible();

  fireEvent.click(get("緑"));
  fireEvent.contextMenu(get("1行2列: 無色、3"));
  const marked = get("1行2列: 無色、3、緑×");
  expect(marked).toBeVisible();
  const green = within(get("緑")).getByTitle("緑").parentElement!;
  const blue = within(get("青")).getByTitle("青").parentElement!;
  const exclusion = within(marked).getByTitle("緑×").parentElement!;
  expect(exclusion.querySelector("path")).toHaveAttribute("d", green.querySelector("path")!.getAttribute("d"));
  expect(exclusion.querySelector("path")).not.toHaveAttribute("d", blue.querySelector("path")!.getAttribute("d"));
  expect(exclusion.querySelector("path[stroke]")).toBeInTheDocument();
  fireEvent.click(get("青"));
  fireEvent.click(get("1行2列: 無色、3、緑×"), { shiftKey: true });
  expect(get("1行2列: 赤、3")).toBeVisible();
  fireEvent.click(get("1行2列: 赤、3"));
  fireEvent.contextMenu(get("1行2列: 赤、3"));
  expect(screen.getByText("ミス: 1回")).toBeVisible();
  fireEvent.click(get("1行1列: 無色"));
  expect(get("1行1列: 赤")).toBeVisible();
});

test("行と列の指定色がそろったらダブルクリックで残りに×を重ね、最後の1色で確定する", () => {
  render(<MinesweeperPage />);
  startColorBoard(4, true);
  const get = (name: string) => screen.getByRole("button", { name });
  const row = get("1行の赤の数: 1");
  fireEvent.doubleClick(row);
  expect(get("1行4列: 無色、0")).toBeVisible();
  fireEvent.click(get("赤"));
  fireEvent.click(get("1行1列: 無色"));
  fireEvent.click(get("緑"));
  fireEvent.doubleClick(row);
  expect(get("1行4列: 無色、0、赤×")).toBeVisible();
  expect(get("1行1列: 赤")).toBeVisible();
  expect(get("2行4列: 無色")).toBeVisible();
  fireEvent.click(get("2行4列: 無色"));
  fireEvent.click(get("3行4列: 無色"));
  fireEvent.click(get("黄"));
  fireEvent.contextMenu(get("1行4列: 無色、0、赤×"));
  expect(get("1行4列: 無色、0、赤×、黄×")).toBeVisible();
  const column = get("4列の緑の数: 2");
  fireEvent.doubleClick(column);
  expect(get("4行4列: 無色、緑×")).toBeVisible();
  fireEvent.doubleClick(column);
  expect(get("1行4列: 青、0")).toBeVisible();
  expect(screen.getByText("ミス: 0回")).toBeVisible();
});

test("ブロック数で行の一部を塗って×を付け、交差する列ではその×も使える", () => {
  render(<MinesweeperPage />);
  fireEvent.click(screen.getByRole("button", { name: "追加ルール" }));
  fireEvent.change(screen.getByLabelText("盤面サイズ"), { target: { value: "5" } });
  fireEvent.change(screen.getByLabelText("カラーモード"), { target: { value: "3" } });
  const worker = { postMessage: jest.fn(), terminate: jest.fn() } as unknown as Worker;
  jest.mocked(createColorWorker).mockReturnValueOnce(worker);
  fireEvent.change(screen.getByLabelText("行列"), { target: { value: "blocks" } });
  const initial = Array(25).fill(7);
  initial[0] = initial[2] = 1;
  initial[4] = initial[8] = 2;
  const data = {
    size: 5, count: 3, difficulty: "easy", initial, numbers: Array(25).fill(null),
    mystery: Array(25).fill(false),
    solution: initial.map((_, i) => i === 4 || i === 8 || i === 18 ? 1 : i === 13 ? 2 : 0),
    lines: [{ axis: "row", index: 0, mode: "blocks", value: 2 },
      { axis: "column", index: 3, mode: "blocks", value: 5 }],
  };
  act(() => worker.onmessage!(new MessageEvent("message", { data })));
  fireEvent.click(screen.getByRole("button", { name: "新しい盤面" }));
  const get = (name: string) => screen.getByRole("button", { name });
  fireEvent.doubleClick(get("1行のブロック: 2"));
  expect(get("1行2列: 赤")).toBeVisible();
  expect(get("1行4列: 無色、緑×")).toBeVisible();
  expect(get("3行4列: 無色")).toBeVisible();
  fireEvent.doubleClick(get("4列のブロック: 5"));
  expect(get("1行4列: 赤")).toBeVisible();
  expect(get("3行4列: 無色、青×")).toBeVisible();
  expect(get("4行4列: 無色")).toBeVisible();
  expect(screen.getByText("ミス: 0回")).toBeVisible();
});

test("最大長の両端にだけ×を付け、複数の塊や行と列で重なる除外から色を確定する", () => {
  render(<MinesweeperPage />);
  fireEvent.click(screen.getByRole("button", { name: "追加ルール" }));
  fireEvent.change(screen.getByLabelText("盤面サイズ"), { target: { value: "6" } });
  fireEvent.change(screen.getByLabelText("カラーモード"), { target: { value: "3" } });
  const worker = { postMessage: jest.fn(), terminate: jest.fn() } as unknown as Worker;
  jest.mocked(createColorWorker).mockReturnValueOnce(worker);
  fireEvent.change(screen.getByLabelText("行列"), { target: { value: "longest" } });
  const initial = Array(36).fill(7);
  initial[1] = initial[2] = initial[24] = 1;
  initial[4] = initial[5] = 2;
  initial[6] = initial[12] = 4;
  const data = {
    size: 6, count: 3, difficulty: "easy", initial, numbers: Array(36).fill(null),
    mystery: Array(36).fill(false),
    solution: initial.map((mask, i) => mask === 7 ? (i === 3 ? 2 : 1) : Math.log2(mask)),
    lines: ["row", "column"].map(axis => ({ axis, index: 0, mode: "longest", value: 2 })),
  };
  act(() => worker.onmessage!(new MessageEvent("message", { data })));
  fireEvent.click(screen.getByRole("button", { name: "新しい盤面" }));
  const get = (name: string) => screen.getByRole("button", { name });
  fireEvent.doubleClick(get("1行の最大長: 2"));
  expect(get("1行1列: 無色、赤×")).toBeVisible();
  expect(get("1行4列: 緑")).toBeVisible();
  expect(get("1行6列: 青")).toBeVisible();
  fireEvent.doubleClick(get("1列の最大長: 2"));
  expect(get("1行1列: 青")).toBeVisible();
  expect(get("4行1列: 無色、緑×")).toBeVisible();
  expect(get("6行1列: 無色")).toBeVisible();
  expect(screen.getByText("ミス: 0回")).toBeVisible();
});

test("0個の列は最初から指定色を除外できる", () => {
  render(<MinesweeperPage />);
  fireEvent.click(screen.getByRole("button", { name: "追加ルール" }));
  fireEvent.change(screen.getByLabelText("カラーモード"), { target: { value: "4" } });
  fireEvent.click(screen.getByLabelText("無色マスを加える"));
  fireEvent.change(screen.getByLabelText("行列"), { target: { value: "count" } });
  makeColorBoard(0.5);
  fireEvent.doubleClick(screen.getByRole("button", { name: "4列の黄の数: 0" }));
  expect(screen.getAllByRole("button", { name: /4列: 無色.*黄×/ })).toHaveLength(3);
  expect(screen.getByRole("button", { name: "3行4列: 赤" })).toBeVisible();
});

test("色付き行列をダブルクリックするとその行列だけで決まるマスをまとめて塗る", () => {
  render(<MinesweeperPage />);
  startColorBoard(2);
  fireEvent.doubleClick(screen.getByRole("button", { name: "4行の赤の数: 4" }));
  expect(screen.getByRole("button", { name: "4行1列: 赤" })).toBeVisible();
  expect(screen.getByRole("button", { name: "4行4列: 赤" })).toBeVisible();
  expect(screen.getByRole("button", { name: "2行1列: 無色" })).toBeVisible();
});

test("8×8のカラーモードの進捗、保留中のヒント、次の盤面の設定をCookieからlocalStorageに移行する", () => {
  const { unmount } = render(<MinesweeperPage />);
  fireEvent.change(screen.getByLabelText("盤面サイズ"), { target: { value: "8" } });
  fireEvent.change(screen.getByLabelText("難易度"), { target: { value: "hard" } });
  fireEvent.click(screen.getByRole("button", { name: "追加ルール" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "？マス" }));
  fireEvent.change(screen.getByLabelText("カラーモード"), { target: { value: "4" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "無色マスを加える" }));
  expect(screen.queryByLabelText("？マス")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("行列"), { target: { value: "count" } });
  makeColorBoard();
  const palette = () => within(screen.getByRole("group", { name: "操作色" }));
  const boardLabels = () => within(screen.getByRole("group", { name: "マインスイーパーの盤面" }))
    .getAllByRole("button").map((button) => button.getAttribute("aria-label"));
  fireEvent.click(palette().getByRole("button", { name: "緑" }));
  fireEvent.contextMenu(screen.getByRole("button", { name: "1行1列: 無色、2" }));
  expect(screen.getByRole("button", { name: "1行1列: 無色、2、緑×" })).toBeVisible();
  const hintButton = () => screen.getByRole("button", { name: "ヒント" });
  const beforeHint = boardLabels();
  expect(beforeHint.join("")).not.toContain("？");
  fireEvent.click(hintButton());
  const reasons = screen.getByLabelText("ヒントの根拠").textContent;
  expect(reasons).toMatch(/数字|行列/);
  const highlighted = screen.getByRole("button", { name: /、ヒント$/ }).getAttribute("aria-label");
  expect(highlighted).toMatch(/無色/);
  const labels = boardLabels();
  expect(labels.map((label) => label?.replace(/、ヒント$/, ""))).toEqual(beforeHint);
  fireEvent.click(screen.getByRole("button", { name: "追加ルール" }));
  fireEvent.change(screen.getByLabelText("カラーモード"), { target: { value: "mine" } });
  expect(document.cookie).not.toContain(`${gameCookieName}=`);
  unmount();
  const oldSave = localStorage.getItem(gameStorageKey)!;
  document.cookie = `${gameCookieName}=${encodeURIComponent(oldSave)}; Path=${cookiePath}`;
  localStorage.removeItem(gameStorageKey);

  render(<MinesweeperPage />);
  expect(document.cookie).not.toContain(`${gameCookieName}=`);
  expect(localStorage.getItem(gameStorageKey)).not.toBeNull();
  expect(boardLabels()).toEqual(labels);
  expect(screen.getByLabelText("ヒントの根拠").textContent).toBe(reasons);
  expect(screen.getByText("8×8・難しい・4色")).toBeVisible();
  expect(palette().getByRole("button", { name: "緑" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("ヒント: 1回")).toBeVisible();
  fireEvent.click(hintButton());
  expect(screen.queryByRole("button", { name: /、ヒント$/ })).not.toBeInTheDocument();
  expect(boardLabels()).not.toEqual(beforeHint);
  expect(screen.getByText("ヒント: 2回")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "追加ルール" }));
  expect(screen.getByLabelText("カラーモード")).toHaveValue("mine");
  fireEvent.click(screen.getByRole("button", { name: "新しい盤面" }));
  expect(screen.getByRole("group", { name: "操作モード" })).toBeVisible();
});

test("カラーモードでは？関連の項目を隠し、マインに戻すと設定を保持する", () => {
  render(<MinesweeperPage />);
  fireEvent.click(screen.getByRole("button", { name: "追加ルール" }));
  fireEvent.click(screen.getByRole("button", { name: "オプション" }));
  fireEvent.click(screen.getByLabelText("？マス"));
  fireEvent.click(screen.getByLabelText("？を空欄にする"));
  for (const value of ["2", "3", "4"]) {
    fireEvent.change(screen.getByLabelText("カラーモード"), { target: { value } });
    expect(screen.queryByLabelText("？マス")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("？を空欄にする")).not.toBeInTheDocument();
  }
  makeColorBoard();
  expect(screen.queryByText("？マス")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "追加ルール" }));
  fireEvent.change(screen.getByLabelText("カラーモード"), { target: { value: "mine" } });
  expect(screen.getByLabelText("？マス")).toBeChecked();
  expect(screen.queryByLabelText("？を空欄にする")).not.toBeInTheDocument();
  makeColorBoard();
  expect(screen.getByLabelText("？を空欄にする")).toBeChecked();
});

test("ランダムスタート後に選んだレベルと抽選された盤面・設定を復元する", () => {
  const random = generator(54);
  const mock = jest.spyOn(Math, "random").mockImplementation(() => random(65536) / 65536);
  try {
    const { unmount } = render(<MinesweeperPage />);
    fireEvent.change(screen.getByLabelText("ランダムのレベル"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("難易度"), { target: { value: "hard" } });
    fireEvent.click(screen.getByRole("button", { name: "ランダムスタート" }));
    expect(screen.getByRole("group", { name: "操作色" })).toBeVisible();
    const rules = screen.getByLabelText("プレイ中の配置ルール").textContent;
    fireEvent.click(screen.getByRole("button", { name: "追加ルール" }));
    const mode = (screen.getByLabelText("カラーモード") as HTMLSelectElement).value;
    unmount();
    render(<MinesweeperPage />);
    expect(screen.getByLabelText("ランダムのレベル")).toHaveValue("3");
    expect(screen.getByLabelText("プレイ中の配置ルール").textContent).toBe(rules);
    expect(screen.getByLabelText("難易度")).toHaveValue("hard");
    fireEvent.click(screen.getByRole("button", { name: "追加ルール" }));
    expect(screen.getByLabelText("カラーモード")).toHaveValue(mode);
  } finally {
    mock.mockRestore();
  }
});

test("ランダム生成中に盤面サイズを変えたら古い結果を破棄する", () => {
  const worker = { postMessage: jest.fn(), terminate: jest.fn() } as unknown as Worker;
  jest.mocked(createColorWorker).mockReturnValueOnce(worker);
  render(<MinesweeperPage />);
  fireEvent.click(screen.getByRole("button", { name: "ランダムスタート" }));
  expect(worker.postMessage).toHaveBeenCalledWith(expect.objectContaining({ size: 4, level: 1 }));
  expect(screen.getByRole("button", { name: "新しい盤面" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("盤面サイズ"), { target: { value: "6" } });
  expect(worker.terminate).toHaveBeenCalled();
  act(() => worker.onmessage!(new MessageEvent("message", { data: null })));
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("button", { name: "ランダムスタート" })).toBeEnabled();
});

test("先読みは設定変更で破棄し、ゲーム開始後に次の問題を準備する", () => {
  const workers: Worker[] = [];
  const factory = jest.mocked(createColorWorker);
  factory.mockImplementation(() => {
    const worker = { postMessage: jest.fn(), terminate: jest.fn() } as unknown as Worker;
    workers.push(worker);
    return worker;
  });
  try {
    const { unmount } = render(<MinesweeperPage />);
    fireEvent.click(screen.getByRole("button", { name: "追加ルール" }));
    const mode = screen.getByLabelText("カラーモード");
    fireEvent.change(mode, { target: { value: "2" } });
    fireEvent.change(mode, { target: { value: "3" } });
    expect(workers[0].terminate).toHaveBeenCalled();
    const next = () => screen.getByRole("button", { name: "新しい盤面" });
    fireEvent.click(next());
    const waiting = () => screen.getByRole("button", { name: "盤面を生成中…" });
    expect(waiting()).toBeDisabled();
    function deliver(index: number, count: 2 | 3) {
      const data = chooseColorPuzzle(4, count, "easy", "none", false, false);
      act(() => workers[index].onmessage!(new MessageEvent("message", { data })));
    }
    deliver(0, 2);
    expect(waiting()).toBeDisabled();
    deliver(1, 3);
    expect(screen.getByText("4×4・簡単・3色")).toBeVisible();
    expect(workers[2].postMessage).toHaveBeenCalledTimes(1);
    deliver(2, 3);
    fireEvent.click(next());
    expect(next()).toBeEnabled();
    expect(workers).toHaveLength(4);
    unmount();
    expect(workers[3].terminate).toHaveBeenCalled();
  } finally {
    factory.mockImplementation(() => { throw new Error("No worker in jsdom"); });
  }
});

test("配置ルールを地雷と色別に設定でき、生成後は盤面とともに復元する", () => {
  const random = generator(198);
  const mock = jest.spyOn(Math, "random").mockImplementation(() => random(65536) / 65536);
  try {
    let page = render(<MinesweeperPage />);
    const open = () => fireEvent.click(screen.getByRole("button", { name: "追加ルール" }));
    const select = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    const next = () => fireEvent.click(screen.getByRole("button", { name: "新しい盤面" }));
    open();
    select("地雷の配置ルール", "groups");
    expect(screen.getByText(/2・3・4個のどれか/)).toBeVisible();
    next();
    expect(screen.getByText("地雷・同数塊")).toBeVisible();
    page.unmount();
    page = render(<MinesweeperPage />);
    expect(screen.getByText("地雷・同数塊")).toBeVisible();
    open();
    select("カラーモード", "3");
    select("赤の配置ルール", "equal");
    expect(screen.getByLabelText("青の配置ルール")).toHaveValue("none");
    next();
    expect(screen.getByText("赤・縦横均等")).toBeVisible();
    page.unmount();
    render(<MinesweeperPage />);
    expect(screen.getByText("赤・縦横均等")).toBeVisible();
  } finally {
    mock.mockRestore();
  }
});

test("横隣はカラー専用で、使用色数に合わせて相手の色を表示する", () => {
  render(<MinesweeperPage />);
  fireEvent.click(screen.getByRole("button", { name: "追加ルール" }));
  const mine = within(screen.getByLabelText("地雷の配置ルール"));
  expect(mine.queryByText(/横隣/)).toBeNull();
  expect(mine.getByText("環状")).toBeInTheDocument();
  expect(mine.getByText("桂馬禁止")).toBeInTheDocument();
  const select = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  select("カラーモード", "2");
  select("青の配置ルール", "horizontal");
  expect(screen.getByLabelText("青の配置ルール")).toHaveDisplayValue("横隣[赤]");
  expect(screen.getByText(/青の左右.*赤が必要/)).toBeVisible();
  select("カラーモード", "4");
  expect(screen.getByLabelText("青の配置ルール")).toHaveDisplayValue("横隣[緑]");
  expect(screen.getByText(/青の左右.*緑が必要/)).toBeVisible();
  select("黄の配置ルール", "horizontal");
  expect(screen.getByText(/黄の左右.*赤が必要/)).toBeVisible();
});

test("折りたたんだ横隣の相手は次の設定ではなくプレイ中の色数で決まる", () => {
  const random = generator(53);
  const mock = jest.spyOn(Math, "random").mockImplementation(() => random(65536) / 65536);
  try {
    render(<MinesweeperPage />);
    const rules = screen.getByRole("button", { name: "追加ルール" });
    fireEvent.click(rules);
    fireEvent.change(screen.getByLabelText("カラーモード"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("青の配置ルール"), { target: { value: "horizontal" } });
    fireEvent.click(screen.getByRole("button", { name: "新しい盤面" }));
    expect(screen.getByText("青・横隣[赤]")).toBeVisible();
    fireEvent.click(rules);
    fireEvent.change(screen.getByLabelText("カラーモード"), { target: { value: "3" } });
    expect(screen.getByLabelText("青の配置ルール")).toHaveDisplayValue("横隣[緑]");
    expect(screen.getByText("青・横隣[赤]")).toBeVisible();
  } finally {
    mock.mockRestore();
  }
});

test("生成できないときはプレイ中の盤面を維持して再試行できる", () => {
  const worker = { postMessage: jest.fn(), terminate: jest.fn() } as unknown as Worker;
  jest.mocked(createColorWorker).mockReturnValueOnce(worker);
  render(<MinesweeperPage />);
  const cell = coveredCell(4, 4);
  fireEvent.click(screen.getByRole("button", { name: "追加ルール" }));
  fireEvent.change(screen.getByLabelText("地雷の配置ルール"), { target: { value: "cover" } });
  fireEvent.click(screen.getByRole("button", { name: "新しい盤面" }));
  act(() => worker.onmessage!(new MessageEvent("message", { data: null })));
  expect(screen.getByRole("alert")).toHaveTextContent("盤面の生成に失敗しました");
  expect(cell).toBeEnabled();
  expect(screen.getByRole("button", { name: "新しい盤面" })).toBeEnabled();
});
