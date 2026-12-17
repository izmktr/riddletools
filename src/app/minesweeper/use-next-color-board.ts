import { useEffect, useRef, useState } from "react";
import { generateRandomBoard, type RandomRequest, type RandomResult, type StartBoard } from "./random-start";
import { generateRuleBoard, type RuleRequest, type RuleBoard } from "./placement-generator";
import { chooseColorPuzzle, type ColorPuzzle } from "./color-puzzles";
import { createColorWorker, type ColorRequest } from "./color-worker-client";
import type { GameSettings } from "./saved-game";

export function useNextColorBoard(settings: GameSettings, previous: ColorPuzzle | undefined, start: (board: StartBoard, options?: RuleRequest) => void, previousMine?: object) {
  const { size, colorMode, difficulty, lineMode, colorless } = settings;
  const [random, setRandom] = useState<RandomRequest | null>(null);
  const [waiting, setWaiting] = useState(false);
  const take = useRef<(() => void) | null>(null);

  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const { mineRule, colorRules, mysteryCells } = settings;
  const previousBoard = colorMode === "mine" ? previousMine : previous;
  useEffect(() => {
    setWaiting(false);
    const rules = colorMode === "mine" ? [mineRule] : colorRules.slice(0, colorMode);
    const active = rules.some(rule => rule !== "none");
    if (!random && !active && colorMode === "mine") return;
    const request: RuleRequest | ColorRequest | RandomRequest = random ?? (colorMode === "mine" || active
      ? { size, count: colorMode, rules, difficulty, mode: lineMode, colorless, mystery: mysteryCells }
      : [size, colorMode, difficulty, lineMode, colorless, false, previous]);
    let worker: Worker | undefined;
    let ready: RuleBoard | RandomResult | null | undefined;
    let requested = !!random;
    let disposed = false;

    function consume() {
      if (disposed) return;
      if (ready === undefined && worker) {
        requested = true;
        setWaiting(true);
        return;
      }
      disposed = true;
      worker?.terminate();
      setWaiting(false);
      const board = ready !== undefined ? ready
        : Array.isArray(request) ? chooseColorPuzzle(...request)
        : "level" in request ? generateRandomBoard(request) : generateRuleBoard(request);
      if (random) setRandom(null);
      if (board && "board" in board) start(board.board, board.options);
      else if (board) start(board);
      else {
        setFailed(true);
        setRetry(value => value + 1);
      }
    }

    function fallback() {
      worker?.terminate();
      worker = undefined;
      if (requested) consume();
    }

    take.current = consume;
    try {
      worker = createColorWorker();
      worker.onmessage = (event: MessageEvent<RuleBoard | RandomResult | null>) => {
        if (disposed) return;
        ready = event.data;
        if (requested) consume();
      };
      worker.onerror = fallback;
      worker.onmessageerror = fallback;
      worker.postMessage(request);
    } catch {
      fallback();
    }
    return () => {
      disposed = true;
      worker?.terminate();
      take.current = null;
    };
  }, [size, colorMode, difficulty, lineMode, colorless, previous, previousBoard, start, mineRule, colorRules, mysteryCells, retry, random]);

  useEffect(() => setFailed(false), [size, colorMode, difficulty, lineMode, colorless, mineRule, colorRules, mysteryCells, previousBoard]);

  return {
    waiting, failed, randomizing: !!random,
    takeNext: () => { setFailed(false); take.current?.(); },
    startRandom: (request: RandomRequest) => { setFailed(false); setRandom(request); },
    cancelRandom: () => setRandom(null),
  };
}
