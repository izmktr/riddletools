import type { ColorCount } from "./color-solver";

// Starting points for mutations, grouped by color count and whether one
// numbered cell has an unknown color. Fresh layouts are also tried every game.
export const startingPoints: Record<ColorCount, {
  normal: [number[], number[]];
  hard: [number[], number[]];
}> = {
  2: {
    normal: [[12919, 26338, 13110], [8697, 10039, 26338]],
    hard: [[250621, 135517, 167902], [23397, 16399, 32711]],
  },
  3: {
    normal: [[414, 4766, 17140], [414, 1568, 17140]],
    hard: [[499306, 259060], [172646, 180812, 138907]],
  },
  4: {
    normal: [[6066, 25305, 29571], [14208, 19297, 21081]],
    hard: [[203896, 47892, 514253], [78432, 104821, 47892]],
  },
};

// Overlapping outer clues for 6–8. Each expansion solves independently of
// the 4×4 corner, but needs combinations of clues even after all singles.
// Keep several geometries for each size and palette.
export const overlapSeeds: Record<6 | 7 | 8, Record<ColorCount, number[]>> = {
  6: {
    2: [263, 398, 2120, 2258, 3767, 4177, 4320, 5178],
    3: [263, 2037, 3447, 3767, 797, 1281, 2227, 3747],
    4: [3970, 281, 797, 1281, 2227, 2938, 3767, 5396],
  },
  7: {
    2: [1315, 10827, 54, 663, 962, 3048, 3826, 4974, 5029, 6117],
    3: [1938, 12313, 2761, 2893, 8528, 8749, 10984, 11691],
    4: [2242, 4974, 10827, 10984, 14652, 1307, 3572, 13975],
  },
  8: {
    2: [6576, 2094, 2963, 3012, 3167, 4893, 6489, 659, 5049, 3489],
    3: [2437, 1182, 1808, 2910, 3713, 3953, 4430, 4893, 6505, 7189],
    4: [
      1182, 1808, 6025, 6344, 7840, 11401, 12930, 20942, 27067, 45481,
      6366, 13289, 20093, 33707, 34160, 35432, 54365, 55709, 55997, 61024, 70851, 75957,
    ],
  },
};
