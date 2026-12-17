import { generateRuleBoard } from "./placement-generator";
import { generator } from "./color-generator";
import { randomLevels, randomOptions, ruleRanges, generateRandomBoard } from "./random-start";

jest.mock("./placement-generator", () => ({
  generateRuleBoard: jest.fn(jest.requireActual("./placement-generator").generateRuleBoard),
}));

test.each(randomLevels)("Lv%i は指定した個数でモードと矛盾しない追加ルールを選ぶ", level => {
  const random = generator(321);
  const mock = jest.spyOn(Math, "random").mockImplementation(() => random(65536) / 65536);
  const totals = new Set<number>();
  try {
    for (let i = 0; i < 120; i++) {
      const options = randomOptions({ level, size: 8, difficulty: "hard", previousLayout: "" });
      const { count, rules, mode, colorless, mystery } = options;
      const mine = count === "mine";
      expect(rules).toHaveLength(mine ? 1 : count);
      expect(mine ? colorless : mystery).toBe(false);
      if (mine) expect(rules).not.toContain("horizontal");
      const active = rules.filter(r => r !== "none");
      expect(new Set(active).size).toBe(active.length);
      totals.add(active.length + Number(!mine) + Number(mode !== "none") + Number(mystery || colorless));
    }
    expect([Math.min(...totals), Math.max(...totals)]).toEqual(ruleRanges[level]);
  } finally {
    mock.mockRestore();
  }
});

test("ルールが成立しない場合は同じレベル内で再抽選する", () => {
  const random = generator(813);
  const mock = jest.spyOn(Math, "random").mockImplementation(() => random(65536) / 65536);
  const generate = jest.mocked(generateRuleBoard).mockReturnValueOnce(null);
  try {
    const result = generateRandomBoard({ level: 3, size: 4, difficulty: "hard", previousLayout: "" });
    expect(generate.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(result?.board).toMatchObject({ size: 4, rules: result?.options.rules, count: result?.options.count });
  } finally {
    generate.mockClear();
    mock.mockRestore();
  }
});
