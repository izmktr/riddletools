import type { chooseColorPuzzle } from "./color-puzzles";

export type ColorRequest = Parameters<typeof chooseColorPuzzle>;
export type GeneratedBoard = ReturnType<typeof chooseColorPuzzle>;

export function createColorWorker() {
  return new Worker(new URL("./color.worker.ts", import.meta.url));
}
