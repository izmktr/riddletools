import type { ColorGame } from "./color-game";
import { palette } from "./color-palette";
import { knownColor } from "./color-solver";
import type { HintReasons } from "./hint-reasons";
import { lineClueLabels } from "./line-clues";
import { nextColorIndex, placements } from "./placement";
import type { Game } from "./saved-game";

export const reasonRing = "outline-2 outline-solid outline-sky-500 -outline-offset-1";

export function HintGuide({ game, reasons }: { game: Game | ColorGame; reasons: HintReasons }) {
  const size = game.puzzle.size;
  const position = (cell: number) => `${Math.floor(cell / size) + 1}行${cell % size + 1}列`;
  const numbers = reasons.numbers.map(i => {
    const n = "visible" in game ? game.visible[i] : game.puzzle.numbers[i];
    return `${position(i)}の「${n}」`;
  });
  const lines = reasons.lines.map(i => {
    const line = "visible" in game ? game.lineClues[i] : game.puzzle.lines[i];
    const color = "color" in line && typeof line.color === "number" ? palette[line.color].name + "の" : "";
    return `${line.index + 1}${line.axis === "row" ? "行" : "列"}の${color}${lineClueLabels[line.mode]}「${line.value}」`;
  });
  const rules = reasons.rules.map(i => {
    const rule = "visible" in game ? game.rule! : game.puzzle.rules![i];
    const name = "visible" in game ? "地雷" : palette[i].name;
    const partner = rule === "horizontal" && "domains" in game
      ? `（左右どちらかに${palette[nextColorIndex(i, game.puzzle.count)].name}）` : "";
    return `${name}の${placements[rule][0]}${partner}`;
  });
  const marks = reasons.marks.map(i => {
    if ("visible" in game) return position(i) + (game.visible[i] === "mine" ? "の旗" : "は開封済み");
    const mask = game.domains[i];
    const c = knownColor(mask);
    const mark = c === undefined
      ? palette.slice(0, game.puzzle.count).flatMap((p, j) => mask & (1 << j) ? [] : [p.name + "×"]).join("・")
      : palette[c].name;
    return `${position(i)}の${mark}`;
  });

  return (
    <aside aria-label="ヒントの根拠" aria-live="polite"
      className="mb-2 max-w-[26rem] space-y-1 rounded border border-sky-300 bg-sky-50 px-3 py-2 text-sm text-slate-900">
      <p className="font-bold"><span className="rounded bg-amber-200 px-1">{position(reasons.target)}</span> の手がかり</p>
      {([["数字", numbers], ["行列", lines], ["配置ルール", rules], ["確定情報", marks]] as const).map(([name, items]) =>
        items.length > 0 && <p key={name}><strong className="mr-2 text-sky-800">{name}</strong>{items.join("、")}</p>
      )}
    </aside>
  );
}
