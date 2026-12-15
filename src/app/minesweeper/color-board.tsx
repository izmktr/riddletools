"use client";

import type { Dispatch, SetStateAction } from "react";
import { colorCleared, playColor, requestColorHint, updateColors, type ColorGame } from "./color-game";
import { colorBit, colors, inferColors, knownColor, type Color, type ColorLine } from "./color-solver";
import { lineCells, lineClueLabels } from "./line-clues";
import { difficultyLabels } from "./puzzles";
import { neighbors } from "./solver";

const palette = [
  { name: "赤", background: "bg-red-200 text-red-950", ink: "text-red-700" },
  { name: "青", background: "bg-blue-200 text-blue-950", ink: "text-blue-700" },
  { name: "緑", background: "bg-green-200 text-green-950", ink: "text-green-700" },
  { name: "黄", background: "bg-yellow-200 text-yellow-950", ink: "text-yellow-800" },
];

type Props = {
  game: ColorGame;
  setGame: Dispatch<SetStateAction<ColorGame | null>>;
  hideCompletedClues: boolean;
  blankMysteryCells: boolean;
};

export default function ColorBoard({ game, setGame, hideCompletedClues, blankMysteryCells }: Props) {
  const { puzzle, domains } = game;
  const { size, count, lines } = puzzle;
  const cleared = colorCleared(game);
  const activeColors = colors.slice(0, count);
  const complete = (cells: number[]) => cells.every((cell) => knownColor(domains[cell]) !== undefined);

  function change(update: (current: ColorGame) => ColorGame) {
    setGame((current) => current ? update(current) : current);
  }

  function play(cell: number, cross: boolean) {
    change((current) => playColor(current, cell, cross));
  }

  function select(color: Color) {
    change((current) => ({ ...current, selected: color }));
  }

  function applyClue(cell: number) {
    change((current) => {
      const numbers = current.puzzle.numbers.map((value, index) => index === cell ? value : null);
      return updateColors(current, inferColors(size, current.domains, numbers, []));
    });
  }

  function applyLine(clue: ColorLine) {
    change((current) => {
      const next = inferColors(size, current.domains, current.puzzle.numbers.map(() => null), [clue]);
      return lineCells(size, clue).every((cell) => knownColor(next[cell]) !== undefined) ? updateColors(current, next) : current;
    });
  }

  return (
    <>
      <div role="group" aria-label="操作色" className="flex flex-wrap gap-2 mb-3">
        {activeColors.map((color) => (
          <button
            key={color}
            type="button"
            aria-pressed={game.selected === color}
            className={`h-10 rounded px-4 text-sm ${palette[color].background} ${game.selected === color ? "ring-2 ring-inset ring-slate-700 font-bold" : ""}`}
            onClick={() => select(color)}
          >
            {palette[color].name}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 text-sm mb-2">
        <span>{size}×{size}・{difficultyLabels[game.difficulty]}・{count}色</span>
        {lines[0] && <span>行列: {lineClueLabels[lines[0].mode]}</span>}
        <span>ミス: {game.misses}回</span>
        <span>ヒント: {game.hints}回</span>
      </div>
      <button
        type="button"
        disabled={cleared}
        className="mb-2 h-10 px-4 rounded bg-amber-100 text-amber-900 text-sm hover:bg-amber-200 disabled:opacity-50"
        onClick={() => change(requestColorHint)}
      >
        ヒント
      </button>
      <div
        role="group"
        aria-label="マインスイーパーの盤面"
        className="grid gap-1 max-w-[26rem] p-1 rounded bg-slate-200 dark:bg-slate-700"
        style={{ gridTemplateColumns: `${lines.length ? "minmax(1.75rem, 0.65fr) " : ""}repeat(${size}, minmax(0, 1fr))` }}
      >
        {lines.map((clue) => {
          const row = clue.axis === "row";
          const hide = hideCompletedClues && complete(lineCells(size, clue));
          const label = `${clue.index + 1}${row ? "行" : "列"}の${clue.mode === "count" ? `${palette[clue.color].name}の` : ""}${lineClueLabels[clue.mode]}`;
          return (
            <button
              key={`${clue.axis}-${clue.index}`}
              type="button"
              disabled={cleared || hide}
              aria-label={`${label}: ${hide ? "確定済み" : clue.value}`}
              className={`min-h-7 rounded text-sm font-bold ${clue.mode === "count" ? palette[clue.color].background : "bg-white text-slate-900"}`}
              style={{ gridColumn: row ? 1 : clue.index + 2, gridRow: row ? clue.index + 2 : 1 }}
              onClick={(event) => { if (event.detail === 0) applyLine(clue); }}
              onDoubleClick={() => applyLine(clue)}
            >
              {!hide && clue.value}
            </button>
          );
        })}
        {domains.map((mask, cell) => {
          const color = knownColor(mask);
          const row = Math.floor(cell / size) + 1;
          const column = cell % size + 1;
          const number = puzzle.numbers[cell];
          const marks = color === undefined ? activeColors.filter((candidate) => !(mask & colorBit(candidate))) : [];
          const mystery = puzzle.mystery[cell];
          const hidden = (mystery && blankMysteryCells) || (hideCompletedClues && color !== undefined && complete(neighbors(size, cell)));
          const value = hidden ? null : mystery ? "？" : number;
          const hinted = game.hint?.cell === cell;
          const label = [
            `${row}行${column}列: ${color === undefined ? "無色" : palette[color].name}`,
            ...(value === null ? [] : [`${value}`]),
            ...marks.map((mark) => `${palette[mark].name}×`),
            ...(hinted ? ["ヒント"] : []),
          ].join("、");
          return (
            <button
              key={cell}
              type="button"
              aria-label={label}
              className={`aspect-square min-w-0 rounded border text-sm sm:text-lg font-bold ${color === undefined ? "bg-white text-slate-900" : palette[color].background} ${
                hinted ? "border-amber-700 ring-2 ring-inset ring-amber-600"
                  : game.mistake === cell ? "border-red-700 ring-2 ring-inset ring-red-600" : "border-slate-400"
              }`}
              style={lines.length ? { gridColumn: column + 1, gridRow: row + 1 } : undefined}
              onClick={(event) => play(cell, event.shiftKey)}
              onDoubleClick={color !== undefined && !hidden && number !== null && !cleared ? () => applyClue(cell) : undefined}
              onContextMenu={(event) => { event.preventDefault(); play(cell, true); }}
            >
              {value}
              {marks.length > 0 && <span aria-hidden="true" className="flex justify-center text-[0.65rem] leading-none">
                {marks.map((mark) => <span key={mark} className={palette[mark].ink}>×</span>)}
              </span>}
            </button>
          );
        })}
      </div>
      <p role="status" className={`mt-3 text-sm ${game.mistake !== null ? "text-red-700 dark:text-red-400" : ""}`}>
        {cleared ? `クリア！ ミス: ${game.misses}回、ヒント: ${game.hints}回`
          : game.mistake !== null ? `その操作は理詰めで確定していません。ミス: ${game.misses}回`
            : game.hint ? "次の一手のマスをハイライトしました。もう一度ヒントを押すと実行します。"
              : "色付きマスで操作色を選び、無色マスはクリックで塗るか、右クリックで色を除外します。"}
      </p>
    </>
  );
}
