"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNextColorBoard } from "./use-next-color-board";
import { ruleMoves, type RuleRequest } from "./placement-generator";
import { randomLevels, ruleRanges, type StartBoard } from "./random-start";
import { mineRuleNames, nextColorIndex, placements, ruleNames, type Placement } from "./placement";
import ColorBoard from "./color-board";
import { palette } from "./color-palette";
import { HintGuide, reasonRing } from "./hint-guide";
import { colorReasons, mineReasons } from "./hint-reasons";
import { startColorGame, type ColorGame } from "./color-game";
import { colorModeLabels, colorModes } from "./color-puzzles";
import { LineClueValue } from "./line-clue-value";
import { lineCells, lineClueCountRange, lineClueLabels, lineModes, type LineClue } from "./line-clues";
import { choosePuzzle, clueLimits, difficulties, difficultyLabels, getPuzzleLayouts, type Difficulty } from "./puzzles";
import { loadGame, saveGame, type Game, type GameSettings, type Mode, type Move } from "./saved-game";
import { boardSizes, decodePuzzle, inferCells, inferFromClue, inferUniqueLine, neighbors, revealSafeCells, type Deductions, type VisibleCell } from "./solver";

function ruleLabel(rule: Placement, i: number, count: number) {
  const name = placements[rule][0];
  return rule === "horizontal" ? `${name}[${palette[nextColorIndex(i, count)].name}]` : name;
}

function ruleHelp(rule: Placement, i: number, count: number) {
  if (rule !== "horizontal") return placements[rule][1];
  const target = palette[nextColorIndex(i, count)].name;
  return `${palette[i].name}の左右どちらか一方、または両方に${target}が必要です。`;
}

const modes = [
  { value: "open", label: "開く" },
  { value: "flag", label: "旗を立てる" },
] as const;

function startGame(difficulty: Difficulty, board: ReturnType<typeof choosePuzzle>): Game {
  return { ...board, difficulty, visible: board.puzzle.initial, misses: 0, mistake: null, hints: 0, hint: null };
}

function deductions(game: Game, hint = false) {
  if (game.rule) return ruleMoves(game.puzzle.size, game.visible, game.lineClues, game.rule, game.puzzle.initial);
  return inferCells(game.puzzle.size, game.visible, hint ? clueLimits[game.difficulty] : undefined, game.lineClues);
}

function isCleared({ puzzle, visible }: Game): boolean {
  return visible.every((cell, index) => cell !== null || puzzle.solution[index] === "mine");
}

function updateBoard(game: Game, visible: readonly VisibleCell[]): Game {
  return { ...game, visible, mistake: null, hint: null };
}

function applyMove(game: Game, { cell, mode }: Move): Game {
  if (mode === "open") return updateBoard(game, revealSafeCells(game.puzzle, game.visible, [cell]));

  const visible = [...game.visible];
  visible[cell] = "mine";
  return updateBoard(game, visible);
}

function applyDeductions(game: Game, { safe, mines }: Deductions): Game {
  if (safe.size === 0 && mines.size === 0) return game;
  const visible = revealSafeCells(game.puzzle, game.visible, safe, { expandZeros: false });
  for (const mine of mines) visible[mine] = "mine";
  return updateBoard(game, visible);
}

export default function MinesweeperPage() {
  const [settings, setSettings] = useState<GameSettings>({
    size: 4, difficulty: "easy", mysteryCells: false, lineMode: "none", hideCompletedClues: false, blankMysteryCells: false,
    colorMode: "mine", colorless: false, mineRule: "none", colorRules: Array(4).fill("none"),
  });
  const { size, difficulty, mysteryCells, lineMode, hideCompletedClues, blankMysteryCells, colorMode, colorless } = settings;
  const [showRules, setShowRules] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [game, setGame] = useState(() => {
    const layout = getPuzzleLayouts(4, "easy")[0];
    return startGame("easy", { layout, puzzle: decodePuzzle(4, layout), lineClues: [], orientation: { rotations: 0, flip: false } });
  });
  const [mode, setMode] = useState<Mode>("open");
  const [colorGame, setColorGame] = useState<ColorGame | null>(null);
  const randomLevel = settings.randomLevel ?? 1;
  const startBoard = useCallback((board: StartBoard, options?: RuleRequest) => {
    if (options) {
      setSettings(current => ({
        ...current, colorMode: options.count, lineMode: options.mode,
        ...(options.count === "mine"
          ? { mineRule: options.rules[0], mysteryCells: options.mystery }
          : { colorRules: current.colorRules.map((rule, i) => options.rules[i] ?? rule), colorless: options.colorless }),
      }));
    }
    if ("layout" in board) {
      setGame(startGame(board.difficulty, board));
      setMode("open");
      setColorGame(null);
    } else setColorGame(startColorGame(board, board.difficulty));
    setShowRules(false);
  }, []);
  const { waiting, failed, takeNext, randomizing, startRandom, cancelRandom } = useNextColorBoard(settings, colorGame?.puzzle, startBoard, game.puzzle);
  const reasons = useMemo(() => colorGame ? colorReasons(colorGame) : mineReasons(game), [game, colorGame]);
  const activeRules = colorGame ? colorGame.puzzle.rules : game.rule ? [game.rule] : undefined;
  const selectedRules = colorMode === "mine" ? [settings.mineRule] : settings.colorRules.slice(0, colorMode);
  function changeRule(index: number, rule: Placement) {
    if (colorMode === "mine") updateSettings({ mineRule: rule });
    else updateSettings({ colorRules: settings.colorRules.map((r, i) => i === index ? rule : r) });
  }
  const [showHelp, setShowHelp] = useState(false);
  const legacyCookie = useRef<string | undefined>(undefined);
  const [saveFailed, setSaveFailed] = useState(false);
  const [storage, setStorage] = useState<"loading" | "ready" | "invalid" | "unavailable">("loading");

  useEffect(() => {
    const saved = loadGame();
    legacyCookie.current = saved.status === "saved" ? saved.legacyCookie : undefined;
    if ("session" in saved && saved.session) {
      setSettings(saved.session.settings);
      setGame(saved.session.game);
      setMode(saved.session.mode);
      setColorGame(saved.session.colorGame);
    }
    setStorage(saved.status === "saved" || saved.status === "empty" ? "ready" : saved.status);
  }, []);

  useEffect(() => {
    if (storage === "loading" || storage === "unavailable") return;
    const saved = saveGame({ settings, game, mode, colorGame }, legacyCookie.current);
    if (saved) legacyCookie.current = undefined;
    setSaveFailed(!saved);
  }, [storage, settings, game, mode, colorGame]);

  const cleared = isCleared(game);
  const activeLineMode = game.lineClues[0]?.mode;
  const lineRange = lineClueCountRange(size);
  const lineHelp = {
    none: "行・列のヒントを表示しません。",
    count: colorMode === "mine" ? "地雷の個数を表示します。" : "表示された色のマス数を示します。",
    blocks: colorMode === "mine" ? "連続する地雷の塊を数えます。1個でも1つの塊です。"
      : "同じ色が連続する塊を数えます。1マスでも1つの塊です。",
    longest: colorMode === "mine" ? "地雷が連続する最大のマス数を示します。"
      : "同じ色が連続する最大のマス数を示します。",
  }[lineMode];

  function updateSettings(next: Partial<GameSettings>) {
    if (randomizing) cancelRandom();
    setSettings((current) => ({ ...current, ...next }));
  }

  function newGame() {
    if (colorMode === "mine" && settings.mineRule === "none") {
      const board = choosePuzzle(size, difficulty, game.layout, { mysteryCells, lineMode });
      setGame(startGame(difficulty, board));
      setMode("open");
      setColorGame(null);
      setShowRules(false);
    } else {
      takeNext();
    }
  }

  function play(cell: number, action: Mode) {
    setGame((current) => {
      if (current.visible[cell] !== null || isCleared(current)) return current;

      const { safe, mines } = deductions(current);
      if ((action === "open" ? safe : mines).has(cell)) {
        return applyMove(current, { cell, mode: action });
      }
      return { ...current, misses: current.misses + 1, mistake: { cell, mode: action } };
    });
  }

  function applyClue(cell: number) {
    setGame((current) => {
      if (isCleared(current)) return current;
      return applyDeductions(current, inferFromClue(current.puzzle.size, current.visible, cell));
    });
  }

  function applyLineClue(clue: LineClue) {
    setGame((current) => {
      if (isCleared(current)) return current;
      return applyDeductions(current, inferUniqueLine(current.puzzle.size, current.visible, clue));
    });
  }

  function requestHint() {
    setGame((current) => {
      if (isCleared(current)) return current;
      const hints = current.hints + 1;
      if (current.hint) return { ...applyMove(current, current.hint), hints };

      const { safe, mines } = deductions(current, true);
      const cell = current.visible.findIndex((_, index) => safe.has(index) || mines.has(index));
      if (cell === -1) throw new Error("No move found on an unfinished Minesweeper board");
      return { ...current, hints, hint: { cell, mode: safe.has(cell) ? "open" : "flag" }, mistake: null };
    });
  }

  return (
    <main className="max-w-xl mx-auto p-4 sm:p-6">
      <div className="mb-4">
        <Link href="/" className="text-sm text-blue-600 hover:text-blue-700 dark:text-blue-400">
          ← トップに戻る
        </Link>
      </div>
      <h1 className="text-2xl font-bold mb-4">マインスイーパー</h1>
      {(storage === "invalid" || storage === "unavailable" || saveFailed) && (
        <p role="alert" className="mb-4 text-sm text-red-700 dark:text-red-400">
          {storage === "unavailable" ? "ブラウザーの保存領域を読み込めないため、盤面や設定を保存できません。"
            : saveFailed ? "盤面や設定を保存できません。ブラウザーのサイトデータの設定と空き容量をご確認ください。"
              : "保存していた状態を復元できなかったため、初期盤面を表示しました。"}
        </p>
      )}
      <button
        type="button"
        className={`mb-4 h-10 px-4 rounded text-sm ${
          showHelp ? "bg-gray-200 text-gray-800 hover:bg-gray-300" : "bg-green-100 text-green-700 hover:bg-green-200"
        }`}
        aria-expanded={showHelp}
        onClick={() => setShowHelp(!showHelp)}
      >
        {showHelp ? "閉じる" : "使い方"}
      </button>
      {showHelp && (colorGame ? (
        <ul className="mb-4 p-4 pl-8 list-disc space-y-2 rounded border border-blue-200 bg-blue-50 text-sm text-slate-800">
          <li>数字は斜めを含む周囲8マスのうち、そのマスと同じ色になるマスの数です。</li>
          <li>色付きのマスを押すと操作色を選び、無色のマスを押すと操作色で塗ります。操作色を除外するには右クリック（または Shift を押しながらクリック）します。</li>
          <li>タッチ操作では未確定マスをダブルタップすると操作色を除外します。選択中の色ボタンを再タップすると連続否定モードになり、1タップで×を付けられます。色ボタンや確定マスをタップすると塗る操作に戻ります。</li>
          <li>理詰めで確定していない操作はミスになります。残り候補が1色になると自動で確定し、全マスの色が決まるとクリアです。</li>
          <li>行列の「数」は表示色の個数、「ブロック」は同色の連続した塊の数（1マスも1つ）、「最大長」は最長の塊の長さです。数字をダブルクリックすると、その行・列だけで色が一通りに決まる場合にまとめて塗ります。「数」の指定色がすでに表示個数に達しているときは、ダブルクリックで残りの未確定マスにその色の×を付けます。「ブロック」では、確定したマスを塗り、残りのマスにも候補から外せる色の×を付けます。「最大長」をダブルクリックすると、最大長に達した塊の両端にある未確定マスに、その塊の色の×を付けます。</li>
          {activeRules ? <li>配置ルールを含めて推理します。簡単は候補の絞り込みだけで、普通と難しいでは仮定と矛盾の確認も使います。</li> : <li>簡単は手がかり2つ以下、普通は3つ以下で次の一手が見つかります。普通には3つ、難しいには4つ以上が必要な局面があります。盤面内と行・列の数字はそれぞれ手がかり1つです。</li>}
          <li>「ヒント」は1回目で対象マスを黄色、手がかりを水色の枠で示し、2回目で色を塗るか除外します。表示と実行はそれぞれ1回と数えます。</li>
        </ul>
      ) : (
        <ul className="mb-4 p-4 pl-8 list-disc space-y-2 rounded border border-blue-200 bg-blue-50 text-sm text-slate-800">
          <li>数字は斜めを含む周囲8マスの地雷の数です。すべての安全なマスを開くとクリアです。</li>
          <li>安全と確定したマスだけを開けます。地雷と確定したマスには旗を立てられます（右クリックでも可）。</li>
          <li>開いた数字をダブルクリック（キーボードでは Enter）すると、その数字と周囲の旗だけで確定するマスをまとめて開くか、旗を立てます。</li>
          <li>行・列の数字をダブルクリックすると、その数字と同じ行・列の開封済みマスや旗だけで配置が一通りに決まる場合に、開封と旗立てをまとめて行います。「ブロック」では、配置が複数あっても地雷と安全が確定したマスだけを反映します。「最大長」をダブルクリックすると、最大長に達した旗の並びの両端にある未開封マスも開きます。</li>
          <li>「ヒント」は1回目で対象マスを黄色、手がかりを水色の枠で示します。もう一度押すとそのマスを開くか、旗を立てます。表示と実行はそれぞれ1回と数えます。</li>
          <li>確定していないマスや操作が合わないマスを選ぶと、盤面はそのままでミスが1回増えます。</li>
          {activeRules ? <li>配置ルールを含めて推理します。簡単は候補の絞り込みだけで、普通と難しいでは仮定と矛盾の確認も使います。</li> : <li>簡単は数字2マス以下、普通は3マス以下で次の一手が見つかります。普通には3マス、難しいには4マス以上が必要な局面があります。</li>}
          {!activeRules && <li>難易度とヒントでは、表示された行・列の数字もそれぞれ手がかり1つとして数えます。盤面全体の地雷の総数は使いません。</li>}
        </ul>
      ))}

      <div className="flex flex-wrap items-end gap-2 mb-2">
        <label className="flex flex-col gap-1 text-sm font-medium">
          盤面サイズ
          <select
            value={size}
            className="h-10 rounded border border-slate-400 px-2 bg-white text-slate-900"
            onChange={(event) => updateSettings({ size: boardSizes[event.currentTarget.selectedIndex] })}
          >
            {boardSizes.map((option) => <option key={option} value={option}>{option}×{option}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          難易度
          <select
            value={difficulty}
            className="h-10 rounded border border-slate-400 px-2 bg-white text-slate-900"
            onChange={(event) => updateSettings({ difficulty: difficulties[event.currentTarget.selectedIndex] })}
          >
            {difficulties.map((option) => <option key={option} value={option}>{difficultyLabels[option]}</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <button
          type="button"
          className="h-10 px-4 rounded bg-slate-100 text-slate-800 text-sm hover:bg-slate-200"
          aria-expanded={showRules}
          aria-controls="minesweeper-rules"
          onClick={() => setShowRules((open) => !open)}
        >
          追加ルール
        </button>
        {!showRules && colorMode !== "mine" && (
          <span className="rounded bg-blue-100 px-2 py-1 text-sm text-blue-900">{colorModeLabels[colorMode]}</span>
        )}
        {!showRules && colorMode !== "mine" && colorless && (
          <span className="rounded bg-slate-100 px-2 py-1 text-sm text-slate-900">無色マス</span>
        )}
        {!showRules && colorMode === "mine" && mysteryCells && (
          <span className="rounded bg-violet-100 px-2 py-1 text-sm text-violet-900">？マス</span>
        )}
        {!showRules && lineMode !== "none" && (
          <span className="rounded bg-teal-100 px-2 py-1 text-sm text-teal-900">行列: {lineClueLabels[lineMode]}</span>
        )}
      </div>
      <div id="minesweeper-rules" hidden={!showRules} className="mb-2 rounded border border-slate-300 p-3 text-sm">
        <label className="flex items-center gap-2 font-medium">
          カラーモード
          <select
            value={colorMode}
            className="h-10 rounded border border-slate-400 px-2 bg-white text-slate-900"
            onChange={(event) => updateSettings({ colorMode: colorModes[event.currentTarget.selectedIndex] })}
          >
            {colorModes.map((option) => <option key={option} value={option}>{colorModeLabels[option]}</option>)}
          </select>
        </label>
        <fieldset className="mt-3 space-y-2 border-t border-slate-300 pt-2">
          <legend className="pr-2 font-medium">配置ルール</legend>
          {selectedRules.map((rule, i) => {
            const name = colorMode === "mine" ? "地雷" : palette[i].name;
            return (
              <div key={i} className="flex items-center gap-2">
                <label className="flex shrink-0 items-center gap-1">
                  <span className={colorMode === "mine" ? "font-medium" : `rounded px-1 font-medium ${palette[i].background}`}>{name}</span>
                  <select aria-label={`${name}の配置ルール`} aria-describedby={`rule-help-${i}`} value={rule}
                    className="h-10 rounded border border-slate-400 bg-white px-1 text-slate-900"
                    onChange={e => changeRule(i, e.currentTarget.value as Placement)}>
                    {(colorMode === "mine" ? mineRuleNames : ruleNames).map(r => <option key={r} value={r}>{ruleLabel(r, i, selectedRules.length)}</option>)}
                  </select>
                </label>
                <p className="text-xs leading-5" id={`rule-help-${i}`}>{ruleHelp(rule, i, selectedRules.length)}</p>
              </div>
            );
          })}
          <p className="text-xs">「新しい盤面」で適用します。組み合わせによっては生成できない場合があります。</p>
        </fieldset>
        {colorMode !== "mine" && (
          <div className="mt-3">
            <label className="flex items-center gap-2 font-medium">
              <input type="checkbox" checked={colorless} aria-describedby="minesweeper-colorless-help"
                onChange={(event) => updateSettings({ colorless: event.currentTarget.checked })} />
              無色マスを加える
            </label>
            <p id="minesweeper-colorless-help" className="mt-1">数字が見えていても、自分の色がまだ分からないマスを加えます。</p>
          </div>
        )}
        {colorMode === "mine" && (
          <div className="mt-3">
            <label className="flex items-center gap-2 font-medium">
              <input type="checkbox" checked={mysteryCells} aria-describedby="minesweeper-mystery-help"
                onChange={(event) => updateSettings({ mysteryCells: event.currentTarget.checked })} />
              ？マス
            </label>
            <p id="minesweeper-mystery-help" className="mt-1">
              すべての地雷を特定できる範囲で、数字をなるべく多く「？」にします。初期盤面に「？」がなく、開いてから現れることもあります。
              「新しい盤面」から適用されます。
            </p>
          </div>
        )}
        <div className="mt-3 flex items-center gap-2">
          <label className="flex shrink-0 items-center gap-1 font-medium">
            行列
            <select
              value={lineMode}
              className="h-10 rounded border border-slate-400 bg-white px-1 text-slate-900"
              aria-describedby="minesweeper-line-help"
              onChange={(event) => updateSettings({ lineMode: lineModes[event.currentTarget.selectedIndex] })}
            >
              {lineModes.map((option) => <option key={option} value={option}>{lineClueLabels[option]}</option>)}
            </select>
          </label>
          <div id="minesweeper-line-help" className="min-w-0 text-xs leading-5" aria-live="polite">
            <p>{lineHelp}</p>
            {lineMode !== "none" && (
              <div className="flex flex-wrap items-center gap-x-2">
                <span aria-hidden="true" className="whitespace-nowrap">
                  {lineMode === "longest" && "行"}<LineClueValue mode={lineMode} axis="row" value={3} />
                  {lineMode === "longest" && <> 列<LineClueValue mode="longest" axis="column" value={3} /></>}
                </span>
                <span>行・列それぞれ{lineRange.min}〜{lineRange.max}本</span>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="mb-2 flex flex-wrap gap-2">
        <button type="button" className="h-10 px-4 rounded bg-blue-600 text-white text-sm hover:bg-blue-700" onClick={newGame} disabled={waiting || randomizing} aria-busy={waiting}>
          {waiting ? "盤面を生成中…" : "新しい盤面"}
        </button>
        <button
          type="button"
          className="h-10 px-4 rounded bg-slate-100 text-slate-800 text-sm hover:bg-slate-200"
          aria-expanded={showOptions}
          aria-controls="minesweeper-options"
          onClick={() => setShowOptions((open) => !open)}
        >
          オプション
        </button>
      </div>
      <div className="mb-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <select aria-label="ランダムのレベル" aria-describedby="random-help" value={randomLevel}
            className="h-10 rounded border border-slate-400 bg-white px-2 text-slate-900"
            onChange={event => updateSettings({ randomLevel: randomLevels[event.currentTarget.selectedIndex] })}>
            {randomLevels.map(level => (
              <option key={level} value={level}>Lv{level}（{ruleRanges[level].join("〜")}個）</option>
            ))}
          </select>
          <button type="button" className="h-10 rounded bg-indigo-600 px-3 font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
            disabled={waiting || randomizing} aria-busy={randomizing}
            onClick={() => startRandom({ size, difficulty, level: randomLevel, previousLayout: game.layout })}>
            {randomizing ? "抽選・生成中…" : "ランダムスタート"}
          </button>
        </div>
        <p id="random-help" className="mt-1 text-xs text-slate-600 dark:text-slate-300">
          サイズと難易度はそのまま。カラー、行列、？マス・無色マス、地雷や各色の配置ルールを各1個と数えます。
        </p>
      </div>
      {failed && <p role="alert" className="mb-3 text-sm text-red-700 dark:text-red-400">
        盤面の生成に失敗しました。もう一度試すか、配置ルールを変更してください。現在の盤面はそのまま遊べます。
      </p>}
      {activeRules && (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm" aria-label="プレイ中の配置ルール">
          <span>この盤面</span>
          {activeRules.map((rule, i) => rule !== "none" && (
            <details key={i} className={`rounded px-2 py-1 ${reasons?.rules.includes(i) ? reasonRing : ""} ${colorGame ? palette[i].background : "bg-slate-100 text-slate-900"}`}>
              <summary className="cursor-pointer">{colorGame ? palette[i].name : "地雷"}・{ruleLabel(rule, i, activeRules.length)}</summary>
              <p className="mt-1">{ruleHelp(rule, i, activeRules.length)}</p>
            </details>
          ))}
        </div>
      )}
      <div id="minesweeper-options" hidden={!showOptions} className="mb-4 rounded border border-slate-300 p-3 text-sm">
        <label className="flex items-center gap-2 font-medium">
          <input
            type="checkbox"
            checked={hideCompletedClues}
            aria-describedby="minesweeper-hide-clues-help"
            onChange={(event) => updateSettings({ hideCompletedClues: event.currentTarget.checked })}
          />
          必要のないヒントを消す
        </label>
        <p id="minesweeper-hide-clues-help" className="mt-1">
          {colorGame ? "マス自身と周囲、または同じ行・列の色がすべて確定した数字を隠します。"
            : "周囲や同じ行・列が開封済みのマスと旗だけになると、数字や「？」を隠します。"}
          今の盤面にすぐ反映されます。
        </p>
        {colorMode === "mine" && !colorGame && (
          <label className="mt-3 flex items-center gap-2 font-medium">
            <input
              type="checkbox"
              checked={blankMysteryCells}
              onChange={(event) => updateSettings({ blankMysteryCells: event.currentTarget.checked })}
            />
            ？を空欄にする
          </label>
        )}
      </div>

      {colorGame ? <ColorBoard game={colorGame} reasons={reasons} setGame={setColorGame} hideCompletedClues={hideCompletedClues} /> : <>
      <div role="group" aria-label="操作モード" className="flex flex-wrap gap-2 mb-3">
        {modes.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            className={`h-10 px-4 rounded text-sm ${
              mode === value ? "bg-slate-700 text-white" : "bg-slate-100 text-slate-800 hover:bg-slate-200"
            }`}
            onClick={() => setMode(value)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-x-4 text-sm mb-2">
        <span>{game.puzzle.size}×{game.puzzle.size}・{difficultyLabels[game.difficulty]}{game.puzzle.solution.includes("?") ? "・？マスあり" : ""}</span>
        {activeLineMode && <span>行列: {lineClueLabels[activeLineMode]}</span>}
        <span>ミス: {game.misses}回</span>
        <span>ヒント: {game.hints}回</span>
      </div>
      <button
        type="button"
        disabled={cleared}
        className="mb-2 h-10 px-4 rounded bg-amber-100 text-amber-900 text-sm hover:bg-amber-200 disabled:opacity-50 disabled:cursor-not-allowed"
        onClick={requestHint}
      >
        ヒント
      </button>
      {reasons && <HintGuide game={game} reasons={reasons} />}
      <div
        role="group"
        aria-label="マインスイーパーの盤面"
        className="grid gap-1 max-w-[26rem] p-1 rounded bg-slate-200 dark:bg-slate-700"
        style={{ gridTemplateColumns: `${activeLineMode ? "minmax(1.75rem, 0.65fr) " : ""}repeat(${game.puzzle.size}, minmax(0, 1fr))` }}
      >
        {game.lineClues.map((clue, index) => {
          const row = clue.axis === "row";
          const hideValue = hideCompletedClues && (cleared
            || lineCells(game.puzzle.size, clue).every((cell) => game.visible[cell] !== null));
          return (
            <button
              key={`${clue.axis}-${clue.index}`}
              type="button"
              disabled={cleared || hideValue}
              aria-label={`${clue.index + 1}${row ? "行" : "列"}の${lineClueLabels[clue.mode]}: ${hideValue ? "確定済み" : clue.value}`}
              className={`min-h-7 rounded bg-teal-100 text-sm font-bold text-teal-900 hover:bg-teal-200 focus-visible:outline-2 focus-visible:outline-teal-700 ${reasons?.lines.includes(index) ? reasonRing : ""}`}
              style={{ gridColumn: row ? 1 : clue.index + 2, gridRow: row ? clue.index + 2 : 1 }}
              onClick={(event) => { if (event.detail === 0) applyLineClue(clue); }}
              onDoubleClick={() => applyLineClue(clue)}
            >
              {!hideValue && <LineClueValue {...clue} />}
            </button>
          );
        })}
        {game.visible.map((visible, index) => {
          const mine = visible === "mine" || (cleared && visible === null);
          const covered = visible === null && !cleared;
          const mystery = visible === "?";
          const numbered = typeof visible === "number";
          const hideValue = (blankMysteryCells && mystery) || (hideCompletedClues && (numbered || mystery)
            && (cleared || neighbors(game.puzzle.size, index).every((cell) => game.visible[cell] !== null)));
          const canApplyClue = numbered && !cleared && !hideValue;
          const row = Math.floor(index / game.puzzle.size) + 1;
          const col = index % game.puzzle.size + 1;
          const missed = game.mistake?.cell === index;
          const hinted = game.hint?.cell === index;
          const label = covered ? "未開封" : mine ? "地雷" : hideValue ? "開封済み" : mystery ? "？（数字不明）" : visible;
          return (
            <button
              key={`${index}-${covered}`}
              type="button"
              disabled={!covered && !canApplyClue}
              style={activeLineMode ? { gridColumn: col + 1, gridRow: row + 1 } : undefined}
              aria-label={`${row}行${col}列: ${label}${hinted ? "（ヒント）" : ""}`}
              className={`aspect-square rounded border text-sm sm:text-lg font-bold focus-visible:outline-2 focus-visible:outline-blue-600 ${
                reasons?.numbers.includes(index) || reasons?.marks.includes(index) ? reasonRing : ""
              } ${
                hinted ? "border-amber-700 bg-amber-200 ring-2 ring-inset ring-amber-600 hover:bg-amber-300"
                  : missed ? "border-red-600 bg-red-100 hover:bg-red-200"
                  : covered ? "border-slate-400 bg-slate-300 hover:bg-slate-400"
                    : mine ? "border-orange-300 bg-orange-100 text-orange-800"
                      : `border-slate-300 bg-white text-blue-900 ${canApplyClue ? "hover:bg-blue-50" : ""}`
              }`}
              onClick={(event) => {
                if (covered) play(index, mode);
                else if (canApplyClue && event.detail === 0) applyClue(index);
              }}
              onDoubleClick={canApplyClue ? () => applyClue(index) : undefined}
              onContextMenu={(event) => {
                event.preventDefault();
                play(index, "flag");
              }}
            >
              {mine ? "⚑" : hideValue ? null : mystery ? "？" : visible}
            </button>
          );
        })}
      </div>
      <p role="status" className={`mt-3 text-sm ${game.mistake ? "text-red-700 dark:text-red-400" : ""}`}>
        {cleared ? `クリア！ ミス: ${game.misses}回、ヒント: ${game.hints}回`
          : game.mistake ? `${game.mistake.mode === "open" ? "安全" : "地雷"}と確定していないマスです。ミス: ${game.misses}回`
            : game.hint ? "次の一手のマスをハイライトしました。もう一度ヒントを押すと実行します。"
              : "数字を手がかりに、開くマスや旗を立てるマスを選んでください。"}
      </p>
      </>}
    </main>
  );
}
