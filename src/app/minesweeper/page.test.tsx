import { fireEvent, render, screen, within } from "@testing-library/react";
import MinesweeperPage from "./page";
import { gameCookieName } from "./saved-game";

const cookiePath = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/minesweeper`;

beforeAll(() => {
  window.history.replaceState(null, "", `${cookiePath}/`);
});

afterEach(() => {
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

  fireEvent.click(hint);
  expect(screen.getByRole("button", { name: "1行2列: 1" })).toBeInTheDocument();
  expect(screen.getByText("ヒント: 2回")).toBeInTheDocument();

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
  }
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

test("Cookieへの書き込みが拒否されても遊べる", () => {
  const cookie = jest.spyOn(document, "cookie", "set").mockImplementation(() => {});
  try {
    render(<MinesweeperPage />);
    expect(screen.getByRole("alert")).toHaveTextContent("盤面や設定を保存できません");
    fireEvent.click(coveredCell(1, 2));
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
  makeColorBoard(count === 2 ? 0.97 : 0.99);
}

function makeColorBoard(sample = 0.99) {
  const random = jest.spyOn(Math, "random").mockReturnValue(sample);
  try {
    fireEvent.click(screen.getByRole("button", { name: "新しい盤面" }));
  } finally {
    random.mockRestore();
  }
}

test("色付きマスで操作色を選べ、除外があと1色になると無色マスを自動で塗る", () => {
  render(<MinesweeperPage />);
  startColorBoard(3, true);
  expect(screen.getByRole("button", { name: "追加ルール" })).toHaveAttribute("aria-expanded", "false");
  const get = (name: string | RegExp) => screen.getByRole("button", { name });

  fireEvent.doubleClick(get("4列の緑の数: 2"));
  expect(get("2行3列: 無色、4")).toBeVisible();
  fireEvent.click(screen.getAllByRole("button", { name: /^\d行\d列: 赤/ })[0]);
  expect(get("赤")).toHaveAttribute("aria-pressed", "true");
  fireEvent.contextMenu(get("2行3列: 無色、4"));
  expect(get("2行3列: 無色、4")).toBeVisible();
  expect(screen.getByText("ミス: 1回")).toBeVisible();

  fireEvent.click(get("緑"));
  fireEvent.contextMenu(get("2行3列: 無色、4"));
  expect(get("2行3列: 無色、4、緑×")).toBeVisible();
  fireEvent.click(get("青"));
  fireEvent.click(get("2行3列: 無色、4、緑×"), { shiftKey: true });
  expect(get("2行3列: 赤、4")).toBeVisible();
  fireEvent.click(get("2行3列: 赤、4"));
  fireEvent.click(get("1行1列: 無色"));
  expect(get("1行1列: 赤")).toBeVisible();
});

test("色付き行列をダブルクリックするとその行列だけで決まるマスをまとめて塗る", () => {
  render(<MinesweeperPage />);
  startColorBoard(2);
  fireEvent.doubleClick(screen.getByRole("button", { name: "1列の青の数: 4" }));
  expect(screen.getByRole("button", { name: "1行1列: 青" })).toBeVisible();
  expect(screen.getByRole("button", { name: "4行1列: 青" })).toBeVisible();
  expect(screen.getByRole("button", { name: "2行4列: 無色" })).toBeVisible();
});

test("8×8のカラーモードの進捗、保留中のヒント、次の盤面の設定をCookieから復元する", () => {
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
  fireEvent.contextMenu(screen.getByRole("button", { name: "2行6列: 無色、3" }));
  expect(screen.getByRole("button", { name: "2行6列: 無色、3、緑×" })).toBeVisible();
  const hintButton = () => screen.getByRole("button", { name: "ヒント" });
  const beforeHint = boardLabels();
  expect(beforeHint.join("")).not.toContain("？");
  fireEvent.click(hintButton());
  const highlighted = screen.getByRole("button", { name: /、ヒント$/ }).getAttribute("aria-label");
  expect(highlighted).toMatch(/無色/);
  const labels = boardLabels();
  expect(labels.map((label) => label?.replace(/、ヒント$/, ""))).toEqual(beforeHint);
  fireEvent.click(screen.getByRole("button", { name: "追加ルール" }));
  fireEvent.change(screen.getByLabelText("カラーモード"), { target: { value: "mine" } });
  expect(document.cookie).toContain(`${gameCookieName}=`);
  expect(document.cookie.length).toBeLessThan(4096);
  unmount();

  render(<MinesweeperPage />);
  expect(boardLabels()).toEqual(labels);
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
