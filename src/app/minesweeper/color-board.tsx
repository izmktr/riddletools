"use client";

import type { Dispatch, SetStateAction } from "react";
import { colorCleared, playColor, requestColorHint, updateColors, type ColorGame } from "./color-game";
import { colorBit, colors, inferColors, knownColor, type Color, type ColorLine } from "./color-solver";
import { LineClueValue } from "./line-clue-value";
import { lineCells, lineClueLabels, longestRunEnds } from "./line-clues";
import { difficultyLabels } from "./puzzles";
import { neighbors } from "./solver";

import { palette } from "./color-palette";
import { HintGuide, reasonRing } from "./hint-guide";
import type { HintReasons } from "./hint-reasons";

function ColorSymbol({ color, excluded = false }: { color: Color; excluded?: boolean }) {
  const { name, fill, ink, shape } = palette[color];
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className={excluded ? "h-full min-w-0 max-w-7 flex-1" : "size-4"}>
      <title>{excluded ? `${name}×` : name}</title>
      <path d={shape} fill={fill} />
      {excluded && <path d="M6.5 6.5l7 7m0-7l-7 7" fill="none" stroke={ink} strokeWidth="2.8" strokeLinecap="round" />}
    </svg>
  );
}

type Props = {
  game: ColorGame;
  reasons?: HintReasons;
  setGame: Dispatch<SetStateAction<ColorGame | null>>;
  hideCompletedClues: boolean;
};

export default function ColorBoard({ game, reasons, setGame, hideCompletedClues }: Props) {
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
      const cells = lineCells(size, clue);
      const countMet = clue.mode === "count"
        && cells.filter(cell => current.domains[cell] === colorBit(clue.color)).length === clue.value;
      if (countMet || cells.every(cell => knownColor(next[cell]) !== undefined)) return updateColors(current, next);
      if (clue.mode !== "longest") return current;

      const domains = [...current.domains];
      const ends = longestRunEnds(cells, clue.value, cell => knownColor(current.domains[cell]));
      for (const { cell, value } of ends) domains[cell] &= ~colorBit(value);
      return updateColors(current, domains);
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
            className={`inline-flex h-10 items-center justify-center gap-1.5 rounded px-3 text-sm ${palette[color].background} ${game.selected === color ? "ring-2 ring-inset ring-slate-700 font-bold" : ""}`}
            onClick={() => select(color)}
          >
            <ColorSymbol color={color} />{palette[color].name}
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
      {reasons && <HintGuide game={game} reasons={reasons} />}
      <div
        role="group"
        aria-label="マインスイーパーの盤面"
        className="grid gap-1 max-w-[26rem] p-1 rounded bg-slate-200 dark:bg-slate-700"
        style={{ gridTemplateColumns: `${lines.length ? "minmax(1.75rem, 0.65fr) " : ""}repeat(${size}, minmax(0, 1fr))` }}
      >
        {lines.map((clue, index) => {
          const row = clue.axis === "row";
          const hide = hideCompletedClues && complete(lineCells(size, clue));
          const label = `${clue.index + 1}${row ? "行" : "列"}の${clue.mode === "count" ? `${palette[clue.color].name}の` : ""}${lineClueLabels[clue.mode]}`;
          return (
            <button
              key={`${clue.axis}-${clue.index}`}
              type="button"
              disabled={cleared || hide}
              aria-label={`${label}: ${hide ? "確定済み" : clue.value}`}
              className={`min-h-7 rounded text-sm font-bold ${reasons?.lines.includes(index) ? reasonRing : ""} ${clue.mode === "count" ? palette[clue.color].background : "bg-white text-slate-900"}`}
              style={{ gridColumn: row ? 1 : clue.index + 2, gridRow: row ? clue.index + 2 : 1 }}
              onClick={(event) => { if (event.detail === 0) applyLine(clue); }}
              onDoubleClick={() => applyLine(clue)}
            >
              {!hide && <LineClueValue {...clue} />}
            </button>
          );
        })}
        {domains.map((mask, cell) => {
          const color = knownColor(mask);
          const row = Math.floor(cell / size) + 1;
          const column = cell % size + 1;
          const number = puzzle.numbers[cell];
          const marks = color === undefined ? activeColors.filter((candidate) => !(mask & colorBit(candidate))) : [];
          const value = hideCompletedClues && color !== undefined && complete(neighbors(size, cell)) ? null : number;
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
              className={`relative aspect-square min-w-0 rounded border text-sm sm:text-lg font-bold ${
                reasons?.numbers.includes(cell) || reasons?.marks.includes(cell) ? reasonRing : ""
              } ${color === undefined ? "bg-white text-slate-900" : palette[color].background} ${
                hinted ? "border-amber-700 ring-2 ring-inset ring-amber-600"
                  : game.mistake === cell ? "border-red-700 ring-2 ring-inset ring-red-600" : "border-slate-400"
              }`}
              style={lines.length ? { gridColumn: column + 1, gridRow: row + 1 } : undefined}
              onClick={(event) => play(cell, event.shiftKey)}
              onDoubleClick={color !== undefined && value !== null && !cleared ? () => applyClue(cell) : undefined}
              onContextMenu={(event) => { event.preventDefault(); play(cell, true); }}
            >
              {marks.length === 0 ? value : (
                <span className="pointer-events-none absolute inset-px flex flex-col items-center justify-center">
                  {value !== null && <span className="flex h-1/2 items-center leading-none">{value}</span>}
                  <span className={`flex w-full justify-center gap-px ${value === null ? "h-3/4" : "h-1/2"}`}>
                    {marks.map(mark => <ColorSymbol key={mark} color={mark} excluded />)}
                  </span>
                </span>
              )}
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
