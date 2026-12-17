import { generateRandomBoard, type RandomRequest } from "./random-start";
import { generateRuleBoard, type RuleRequest } from "./placement-generator";
import { chooseColorPuzzle } from "./color-puzzles";
import type { ColorRequest } from "./color-worker-client";

// Publish a playable board early. While the user is still playing, let a
// longer search replace it only if the requested difficulty is preserved.
self.onmessage = ({ data }: MessageEvent<ColorRequest | RuleRequest | RandomRequest>) => {
  if (!Array.isArray(data)) {
    self.postMessage("level" in data ? generateRandomBoard(data) : generateRuleBoard(data));
    self.close();
    return;
  }
  const [size, count, difficulty, mode, colorless, mystery, previous] = data;
  const first = chooseColorPuzzle(size, count, difficulty, mode, colorless, mystery, previous, 20);
  self.postMessage(first);
  const next = chooseColorPuzzle(size, count, difficulty, mode, colorless, mystery, previous ?? first, 160);
  if (next.difficulty === difficulty) self.postMessage(next);
  self.close();
};
