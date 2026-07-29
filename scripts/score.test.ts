/**
 * STUB — filled in by Lead prompt L2 alongside scripts/score.ts.
 * Table-driven proof of both formulas, both tiebreak rules, and that
 * activity volume can never beat consequence (the anti-volume invariant).
 */
import { describe, expect, it } from "vitest";
import rubric from "../rubric.json" with { type: "json" };

describe("rubric contract (pre-score.ts stub)", () => {
  it("portfolio weights are diminishing and match the plan", () => {
    expect(rubric.portfolioWeights).toEqual([1, 0.5, 0.25]);
  });
  it("dimension weights sum to 1", () => {
    const sum = Object.values(rubric.dimensions).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1);
  });
  it("funnel sizes match the plan", () => {
    expect(rubric.funnel).toMatchObject({
      shortlist: 10,
      deepRatePerCandidate: 4,
      rankOnTop: 3,
      publish: 5,
    });
  });
});
