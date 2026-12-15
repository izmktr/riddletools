import { lineClueCountRange, makeLineClue, type LineClue, type LineMode } from "./line-clues";
import { decodePuzzle, type BoardSize } from "./solver";

export const difficultyLabels = {
  easy: "簡単",
  normal: "普通",
  hard: "難しい",
};
export type Difficulty = keyof typeof difficultyLabels;
export const difficulties = ["easy", "normal", "hard"] as const;
export const clueLimits: Record<Difficulty, 2 | 3 | undefined> = { easy: 2, normal: 3, hard: undefined };
export type Orientation = { rotations: number; flip: boolean };

// * is a mine, o is an open clue, and . is a covered safe cell.
// ? and x are open and covered mystery clues; in standard games they become o and .
// The mystery masks leave only clues needed to deduce every mine at the stated difficulty.
const puzzleLayouts: Record<BoardSize, Record<Difficulty, readonly string[]>> = {
  4: {
    easy: [
      "ox*o..?***.x?xxx",
      "x**?.*oxxox.xo.x",
      "o*xo*x.*o.x.x?x*",
      "x?.*xo**xxxo?xox",
      "o**o.*o....*.o..",
      "*oo*..*.o..oo...",
    ],
    normal: [
      "xxo.*.*.xoxoox*x",
      ".o...*.*.oo..o**",
      "xo**.o*..?*...oo",
      "xx.xo..*o*o.*xoo",
      "x.x**.oox.*?o*xo",
      "*.o...o*..o..*..",
    ],
    hard: [
      "**o.oxxxo.xo*.o*",
      "o.o**o...*..o.o.",
      "*x.?.oo*ox.**o..",
      ".**o?.oxox.x**ox",
      "*o*.xxxoxoxxx*o*",
      "?*xoxxo*o*.*.o.x",
      "o..*.*.*o*x?xo*o",
      "x.*o**oxxo..o**x",
    ],
  },
  5: {
    easy: [
      "x**oxx..xx**o??*ox.???xxo",
      "*ox*x.o.?ox..**x**.xox?xo",
      "x..o?**xxx*.*x*?xo.??x?ox",
      "xx.*oxoo.*xxo*x*o..*?xxx*",
      "*.oo*...o*........o.*..*o",
      "**oo...**..o..*..o..oo*..",
    ],
    normal: [
      "?x*?ox*..oo.o*x.o**xxx?xo",
      "xxo*ox..xx.x.oxx.?.****.x",
      "x.o*o*..*?.*.*xx**oxoxxxx",
      "*oxxxox.o**xo.*xo*o*xxo*x",
      "*..o.o.o*.*...ooo.*o..*o*",
      "*o.o*o*o.o.o.*.*...o**...",
    ],
    hard: [
      "*x**ox.o..xo**o?.x.x**xxx",
      ".xooxoxo*.*..x**.xx??**xo",
      "x***ooxox.*.*o..?...x.*.x",
      "xxx.x*o*o*x...xox*oo*ox**",
      "**....o.o.*ooo*o.o*...*o.",
      "*o.*.o.oo..*.*.*o.*.*o.o.",
    ],
  },
  6: {
    easy: [
      "o*o.x*ox**.*.x.ox*x.??.*x..*o?x?*xxx",
      "x..ox?*..x.xxo**ox**xo*??..x.?*xxxxx",
      "xx..x*o.xxo*o?.*xx*.xx?ox..xo*x**x*o",
      "xxo?xxo..x.xx*.xox*.xx.?****o*xo*.xx",
      ".**o*.o.o.*o*o.oo...o..o....**o**.*o",
      ".o....*.o**...*o.*.o.o*.*o...*.ooo*.",
    ],
    normal: [
      "*?xo.x.x?x.?oxo**o*..o*.oxx*.*xo*o?x",
      "xx*ox*.x.xoo*..*ox*.x.ox*ox..??xx**x",
      "o.o.o.o**.o*...o.*.o....**.o*.**..*o",
      "*x.o.xoo?.*?x*..o*.*.x*o.*x*.xxoo.xx",
      "*ooxoxxx*xx*.o..xox*..*o?.x..o***x*x",
      "...*oo.*o....o.oo.*..*..*...*.*o..*.",
    ],
    hard: [
      "oxox?*.*...*xo*oxxoxo*xo*ooxo.x*o.*x",
      "?xxx?ox*.*xx.o.*.*.*oo**x?oo.x*ox**o",
      "o.xxxxo.*o.x**..*xx.x.oo*o**oxx.?xo?",
      "o?x.xox**xo*o*o*x.*xx**.x.o.x*xxx..x",
      ".o.oo.*oo*o.o*...*...*oo...o.o.**.*o",
      "oo.*o.*..oo....o.*...*o...o...oo*o**",
    ],
  },
  7: {
    easy: [
      "o...oo..o*.o*..o...*.o*...oo...o..o**o..*.**.*oo*",
      "ox.xx*?*xx.*o?oxo?x.*x*?xox***.*..x..x?x*.x.oxox*",
      "xx**oxx..***o?*oxo?*x.xox..x.?ox.*xxo*o.*ox?.*x*x",
      "?*xxx*oo?o.*o*xoxx?.xxx?xxx*xx*.oxxxo*...xx*.*?xx",
      "o?x*x**x.oxxooo*.?*x*?x?..*xxoxo.o??..?..?x*?*xx*",
      "o.......*.**........o.o*..*.o**..*.o.o***.o..oo..",
    ],
    normal: [
      "**.x*?x.o?oxo?xoo*ox.xxo.*.?x*...x*x.x**.ox*.oxxx",
      "ox*.x.x?**xo*xoo.o.xxx*.ox*.*ox.*oxxx*ox.xxoxx*?*",
      "x.oxo.xo.*x**x**oo.xx?.xo*.*x.x...**xo*xox?xxxx.x",
      "?xoo.ox*.x*x*.xxx*ox?*.x**.*ox.o.xo?x..**x?oxx.o*",
      "o.*.o.*.o.*.o.*..*.........o..o*oo*.*oo......**o.",
      ".*..o*ooo.*.o.*o**o*.*......oo.o.*o..*..*oo*...*.",
    ],
    hard: [
      "*oo.*?x?*??xoxx?x*.o.x.x*.**oo...*x**..*xoxo?*.*.",
      "oo.x**x*x*o.*.x*..o..o.x**.**oxoo*.xo*..?oo?xxoo*",
      "x**x*oox..x...o.o*.*xxx.xoxx*..x*.x*x*.?oxxo***ox",
      "xxxo*oxx.o*xx.?.x*?o***oxx..xxo?*xxxooxoxox?*xxx*",
      ".o*.....o...**..o..*.***.oo.*..o..o...*o*.*.o.**.",
      "*.o*...oo*........o..**o.*.**.oo.o.o*o...*.o*o*o*",
    ],
  },
  8: {
    easy: [
      "*x.x??xx..*x*x.?o.xx*.?o**x.o*?xox*x?.??o?x.***xo*..o*..x?xx?*xo",
      "xxo??ox*x.o.x*ox**x*.?x.oxxxo**oxox.xx.*x*o.xoxxx*?o*...xoxxxx*x",
      "?.x*xx.*o?.*xo.x.?*o.x*.x*.x?.*o*o**xxx*xoxx?o.xx.x?.x?xo*xxxxo*",
      "xxx*oxxoxoxx**.xx.o*x.*xxx.*o?**?xoxxo?o??.o*x.*?oxx*?o*x*oxoxxx",
      ".....*..*o*o*....*..ooooo.*.oo*.*....oooo..oo.*o.*o..***...*o.o.",
      "...o****o...o.*ooo.o.....*o..o**o...o.*...oo..ooo*..o..*o*..o.oo",
    ],
    normal: [
      "xo*.x*.o*x*x.x.ox.oxx..*x.xx..xx*?*.**o*oxo**.xxo?x.ox.xx?*x*.*x",
      "***oo...**o.**...o*o.*.....*.........o**....oo..oo..*.o**.*..*..",
      "oo.xo*o*.*x*.*xo.*.?*ox*xo?.**.**xox..?xx..xox*oxxo*o..x*ox.*.**",
      "o*x*.*x?***o*oo*xx.xoo.?o*?.*o.x.x.?x*x..x**o.?xx*?.*o**??.x*.oo",
      "xox*o.*x*xoxox..*.x..xoxxo.*x*o..x*?x*.o*.x*o..*o*.o.*.*xx.xx.*x",
      "..o*.o..***.**.*.o.o....o**.**...oo*.*o.*..***.....ooo..o*....o.",
    ],
    hard: [
      "*.xo?oox**.*?x*.o*x..*x**x**.....oo*?*ox.x?xoxxx*oxo.xo*xxxxx?**",
      "x.x?o.*x*xox*xox*o.*o***x?x.*?xo.*..o.x*.*x*.o.xoxo*.xx.x**xxx**",
      "xo*xoo*ox*.?**x*x*.oo*.xx.oxx.ooo.xoo.*.x*xx*.xxoxox.o.oxx*xx*x*",
      "x.*x.x*xox?.x.xo*o.xo*.x***ox.x**o.x**.xxxxo.*o*o.**o*.?x?.xxxxo",
      "oo...oo*..o**o..**o**..*..**o..oo..o...*.*....o..*o.*.o.o.o.o*..",
      "o..**o.*oo*...oo*o...**.*o.....o..*..**...*...*.*..*....o*.o*o*o",
    ],
  },
};

// In template order: row indices:column indices, then extra mystery coordinates in
// count/blocks/longest mode. Coordinates are zero-based; "-" omits a template.
const lineVariants: Record<BoardSize, Record<Difficulty, readonly string[]>> = {
  4: {
    easy: ["3:0", "20:01/1012213132/10213132/1012213132", "201:201/0003122021/00031220/031220", "2:0", "30:01", "301:102"],
    normal: ["3:0/11//11", "-", "01:1/132032/102032/132332", "3:0/0210/1222/0210", "23:30/011130/01/0111", "201:201"],
    hard: ["-", "-", "-", "-", "-", "01:3/2232/22/2232", "2:3/02//02", "03:0/0122/01/0122"],
  },
  5: {
    easy: ["1:3/2244/2244/2244", "10:01/101421/011021/101421", "012:301/01020321/010233/010221", "0123:1023/020411132231/04112231/0204132231", "2:1", "30:01"],
    normal: ["0:1/1213//1213", "03:01/20/43/43", "-", "0123:023/0110121322/0110121322/1242", "0:4", "12:03"],
    hard: ["0:0/11/1114", "1:2", "04:0/2141/3041/21303243", "3:34/0322/03", "-", "-"],
  },
  6: {
    easy: ["01:40/000310222341/0003102241/0003222341", "012:501/0103111441/010311121441/01021114", "0123:0123/021420414244/021420414244/142042", "10:40/022451/0224/022451", "301:301", "0123:1023"],
    normal: ["-", "02:124/0310122234/0310122234/1222", "245:025", "01:34/0304102235/030435/03303552", "013:012/01022021/010220223241/010232", "2014:13"],
    hard: ["02:14/001012234253/001012234253/12424553", "-", "-", "34:04/00203543/203543/253543", "235:012", "-"],
  },
  7: {
    easy: ["40:40", "012:201/0002152050/0002155051/001550", "3012:6012/041011212330343540445154/10152123303435404454/0410212334404454", "20134:01234/06101213152125515354/06101215212551/061025515354", "10:20/001115202251/001115202251/001115202251", "012:601"],
    normal: ["-", "014:012/0003334161/3341/000341", "1234:0123/10223541455265/10313541/012465", "-", "12:01", "012:123"],
    hard: ["01:20/3140/3140/4061", "345:01/0023415160/233044465156/002231445660", "45:13/144255/14/55", "26:126/0516325256/0516325256/52", "01:01", "014:014"],
  },
  8: {
    easy: ["012:301/0210112164/0210112164/64", "0123:2013/1116243034415271/1116273771/162430", "60123:40123/01061216202327415170/061220273270/0612202341", "401:012/041121224261/0411214261/042242526174", "0123:0123", "20134:20134"],
    normal: ["014:134/011421222650/011421222650/34", "1234:0234", "-", "-", "0123:0125/011216172140606264/011216214060/0121404647", "60157:157"],
    hard: ["501:402/01061763/0123364263/011763", "4567:0123/011222334350566064/12223340435060/01435060", "245:257/040531323566/0405323566/3637", "023:156/012646/15242646/1517", "0246:245", "-"],
  },
};

const extraLongestLayouts: Partial<Record<BoardSize, Partial<Record<Difficulty, readonly [layout: string, position: string][]>>>> = {
  4: { normal: [["x..xoxx*?*ox*xox", "3:02"]] },
  5: { normal: [
    ["*x.xxoxxo**xo.*.?*?*xx?*x", "013:0234"],
    ["x.o*o*..*o.*.*.x**o.x.x.x", "0:1"],
  ] },
  6: {
    normal: [["*xox?xxx*x.*.?..xo.*x.*o?xxx.o***.*x", "0135:012"]],
    hard: [["oxoxo*.*..x*xo*ox.oxo*xx*ooxoxx*?x*x", "02:145"]],
  },
};

function standardLayout(layout: string): string {
  return layout.replaceAll("?", "o").replaceAll("x", ".");
}

function hasMysteryCells(layout: string): boolean {
  return /[?x]/.test(layout);
}

export function getPuzzleLayouts(size: BoardSize, difficulty: Difficulty, mysteryCells = false) {
  const layouts = puzzleLayouts[size][difficulty];
  return mysteryCells ? layouts.filter(hasMysteryCells) : layouts.map(standardLayout);
}

export function getLineLayouts(size: BoardSize, difficulty: Difficulty, mode: LineClue["mode"], mysteryCells: boolean) {
  const { min, max } = lineClueCountRange(size);

  function parseIndices(indices: string): number[] {
    const lines = [...indices].map(Number);
    if (lines.length < min || lines.length > max || new Set(lines).size !== lines.length
      || lines.some((line) => !Number.isInteger(line) || line < 0 || line >= size)) {
      throw new Error("Invalid Minesweeper line indices");
    }
    return lines;
  }

  function withPlacement(layout: string, position: string) {
    const [rows, columns] = position.split(":");
    return { layout, rows: parseIndices(rows), columns: parseIndices(columns) };
  }

  const layouts = puzzleLayouts[size][difficulty].flatMap((layout, index) => {
    const [position, count = "", blocks = "", longest = ""] = lineVariants[size][difficulty][index].split("/");
    if (position === "-" || (mysteryCells && !hasMysteryCells(layout))) return [];
    const cells = [...(mysteryCells ? layout : standardLayout(layout))];
    if (mysteryCells) {
      const positions = { count, blocks, longest }[mode];
      for (let i = 0; i < positions.length; i += 2) {
        const cell = Number(positions[i]) * size + Number(positions[i + 1]);
        if (cells[cell] !== "o" && cells[cell] !== ".") throw new Error("Invalid extra mystery cell");
        cells[cell] = cells[cell] === "o" ? "?" : "x";
      }
    }
    return [withPlacement(cells.join(""), position)];
  });
  if (mode === "longest") {
    for (const [layout, position] of extraLongestLayouts[size]?.[difficulty] ?? []) {
      layouts.push(withPlacement(mysteryCells ? layout : standardLayout(layout), position));
    }
  }
  return layouts;
}

function puzzleChoices(size: BoardSize, difficulty: Difficulty, mysteryCells: boolean, lineMode: LineMode) {
  return lineMode === "none"
    ? getPuzzleLayouts(size, difficulty, mysteryCells).map((layout) => ({ layout, rows: [], columns: [] }))
    : getLineLayouts(size, difficulty, lineMode, mysteryCells);
}

export function orientedSources(size: BoardSize, { rotations, flip }: Orientation): number[] {
  return Array.from({ length: size ** 2 }, (_, index) => {
    let row = Math.floor(index / size);
    let col = index % size;
    for (let turn = 0; turn < rotations; turn++) {
      [row, col] = [col, size - 1 - row];
    }
    if (flip) col = size - 1 - col;
    return row * size + col;
  });
}

export function orientedLine(size: BoardSize, sources: readonly number[], { axis, index }: Pick<LineClue, "axis" | "index">) {
  const start = sources.indexOf(axis === "row" ? index * size : index);
  const next = sources.indexOf(axis === "row" ? index * size + 1 : index + size);
  const row = Math.floor(start / size);
  return row === Math.floor(next / size) ? { axis: "row", index: row } as const : { axis: "column", index: start % size } as const;
}

function orientPuzzle(
  size: BoardSize,
  { layout, rows, columns }: { layout: string; rows: readonly number[]; columns: readonly number[] },
  lineMode: LineMode,
  orientation: Orientation,
) {
  const sources = orientedSources(size, orientation);
  const oriented = sources.map((index) => layout[index]).join("");
  const puzzle = decodePuzzle(size, oriented);
  if (lineMode === "none") return { layout, puzzle, lineClues: [], orientation };

  const clueMode = lineMode;
  function orientClue(position: Pick<LineClue, "axis" | "index">): LineClue {
    const { axis, index } = orientedLine(size, sources, position);
    return makeLineClue(puzzle, clueMode, axis, index);
  }
  const lineClues = [
    ...rows.map((index) => orientClue({ axis: "row", index })),
    ...columns.map((index) => orientClue({ axis: "column", index })),
  ];
  return { layout, puzzle, lineClues, orientation };
}

export function choosePuzzle(
  size: BoardSize,
  difficulty: Difficulty,
  previousLayout: string,
  { mysteryCells = false, lineMode = "none" }: { mysteryCells?: boolean; lineMode?: LineMode } = {},
) {
  const previous = standardLayout(previousLayout);
  const choices = puzzleChoices(size, difficulty, mysteryCells, lineMode).filter(({ layout, rows, columns }) => {
    if (standardLayout(layout) === previous) return false;
    if (lineMode !== "longest") return true;
    // Keep older all-1 layouts available to restorePuzzle, but don't generate them again.
    const puzzle = decodePuzzle(size, layout);
    return rows.some((row) => makeLineClue(puzzle, lineMode, "row", row).value !== 1)
      || columns.some((column) => makeLineClue(puzzle, lineMode, "column", column).value !== 1);
  });
  if (choices.length === 0) throw new Error("No eligible Minesweeper puzzle layout");
  const choice = choices[Math.floor(Math.random() * choices.length)];
  return orientPuzzle(size, choice, lineMode, { rotations: Math.floor(Math.random() * 4), flip: Math.random() < 0.5 });
}

export function restorePuzzle(size: BoardSize, difficulty: Difficulty, layout: string, lineMode: LineMode, orientation: Orientation) {
  const choice = puzzleChoices(size, difficulty, hasMysteryCells(layout), lineMode).find((candidate) => candidate.layout === layout);
  return choice ? orientPuzzle(size, choice, lineMode, orientation) : null;
}
