/**
 * Table-driven proof of the ranking semantics the type system cannot prove:
 * both formulas, both tiebreak rules, boundary-tie inclusion, residual ties,
 * and the anti-volume invariant (volume can never beat consequence).
 */
import { describe, expect, it } from "vitest";
import rubric from "../rubric.json" with { type: "json" };
import type { DeepRating } from "../web/src/lib/schemas.js";
import {
  contributionScore,
  portfolioScore,
  provisionalScore,
  rankPortfolios,
  selectShortlist,
  tiebreakCounts,
} from "./score.js";

const rating = (c: number, r: number, l: number, q: number): DeepRating => {
  const dim = (rating: number) => ({
    rating,
    justification: "t",
    evidenceUrl: "https://github.com/PostHog/posthog/pull/1",
    basis: "inference" as const,
  });
  return {
    prNumber: 1,
    consequence: dim(c),
    reach: dim(r),
    leverage: dim(l),
    riskReductionQuality: dim(q),
    confidence: "high",
  };
};

describe("contributionScore", () => {
  it.each([
    [[3, 3, 3, 3], 3],
    [[0, 0, 0, 0], 0],
    [[3, 3, 2, 2], 2.5],
    [[3, 2, 2, 2], 2.25],
    [[2, 1, 1, 0], 1],
  ] as const)("ratings %j -> %d (equal weights)", (rs, expected) => {
    expect(contributionScore(rating(...(rs as unknown as [number, number, number, number])))).toBe(expected);
  });

  it("respects non-equal rubric weights", () => {
    expect(
      contributionScore(rating(3, 0, 0, 0), {
        consequence: 0.7,
        reach: 0.1,
        leverage: 0.1,
        riskReductionQuality: 0.1,
      })
    ).toBe(2.1);
  });
});

describe("portfolioScore", () => {
  it.each([
    [[3, 3, 3], 5.25], // maximum
    [[3], 3], // single contribution: no phantom credit
    [[3, 2], 4], // two contributions
    [[2.5, 2.25, 1.75], 4.06],
    [[1, 1, 1, 1], 1.75], // 4th contribution NEVER counts
    [[3, 3, 3, 3], 5.25],
  ] as const)("scores %j -> %d", (scores, expected) => {
    expect(portfolioScore(scores as unknown as number[])).toBe(expected);
  });

  it("order-independent (sorts best-first internally)", () => {
    expect(portfolioScore([1.75, 2.5, 2.25])).toBe(portfolioScore([2.5, 2.25, 1.75]));
  });
});

describe("anti-volume invariant", () => {
  it("40 mediocre PRs lose to 3 consequential ones", () => {
    const grinder = portfolioScore(Array(40).fill(1.5));
    const craftsman = portfolioScore([3, 2.75, 2.5]);
    expect(craftsman).toBeGreaterThan(grinder);
    // grinder's ceiling is 1.5*1.75 = 2.63 no matter how many PRs
    expect(grinder).toBe(2.63);
  });

  it("provisional: 20 significance-2 PRs lose to two 5s", () => {
    expect(provisionalScore(Array(20).fill(2))).toBeLessThan(provisionalScore([5, 5]));
  });
});

describe("shortlist selection (provisional tiebreak + boundary ties)", () => {
  const e = (login: string, sigs: number[]) => ({
    login,
    provisionalScore: provisionalScore(sigs),
    ...tiebreakCounts(sigs),
  });

  it("tiebreak: same score, more 5s wins", () => {
    // [5,5,0...] -> 7.5 ; [5,4,1] -> 7.25 — construct equal scores instead:
    // [5,4,3] = 5+2+.75 = 7.75 ; [5,5,1] = 5+2.5+.25 = 7.75 — equal score, count5 differs
    const a = e("more-fives", [5, 5, 1]);
    const b = e("fewer-fives", [5, 4, 3]);
    expect(a.provisionalScore).toBe(b.provisionalScore); // guard: the tie is real
    const out = selectShortlist([b, a], 1);
    expect(out[0]!.login).toBe("more-fives");
  });

  it("boundary ties are ALL included even beyond size", () => {
    const strong = Array.from({ length: 9 }, (_, i) => e(`strong-${i}`, [5, 5, 5]));
    const tied = ["tie-a", "tie-b", "tie-c"].map((l) => e(l, [4, 4, 4]));
    const weak = [e("weak", [1, 1, 1])];
    const out = selectShortlist([...weak, ...tied, ...strong], 10);
    expect(out).toHaveLength(12); // 9 strong + all 3 boundary-tied
    expect(out.map((x) => x.login)).not.toContain("weak");
    expect(out.map((x) => x.login)).toEqual(
      expect.arrayContaining(["tie-a", "tie-b", "tie-c"])
    );
  });

  it("deterministic: login breaks full-key ties, stable across input order", () => {
    const a = e("alpha", [3, 3, 3]);
    const b = e("beta", [3, 3, 3]);
    expect(selectShortlist([b, a], 2).map((x) => x.login)).toEqual(["alpha", "beta"]);
    expect(selectShortlist([a, b], 2).map((x) => x.login)).toEqual(["alpha", "beta"]);
  });
});

describe("final ranking (portfolio tiebreak + residual ties)", () => {
  it("REGRESSION (adverse P1): portfolio outranks a bigger best-contribution", () => {
    // spiky best=3 but portfolio 3.0; steady best=2.9 but portfolio 5.08
    const out = rankPortfolios([
      { login: "spiky-single", scores: [3] },
      { login: "steady-strong", scores: [2.9, 2.9, 2.9] },
    ]);
    expect(out.find((r) => r.login === "steady-strong")!.rank).toBe(1);
    expect(out.find((r) => r.login === "spiky-single")!.rank).toBe(2);
  });

  it("equal portfolio, better best-contribution wins", () => {
    // [3, 1, 1] -> 3.75 ; [2.5, 2, 1.5] -> 3.875 — need equal portfolios:
    // [3, 1.5, 1] = 4.0 ; [2.5, 2.5, 1] = 4.0 — equal, tiebreak by best (3 > 2.5)
    const out = rankPortfolios([
      { login: "flat", scores: [2.5, 2.5, 1] },
      { login: "spiky", scores: [3, 1.5, 1] },
    ]);
    expect(out.find((r) => r.login === "spiky")!.rank).toBe(1);
    expect(out.find((r) => r.login === "flat")!.rank).toBe(2);
    expect(out[0]!.residualTieWith).toHaveLength(0);
  });

  it("identical triples = residual tie: same rank, flagged, competition numbering", () => {
    const out = rankPortfolios([
      { login: "twin-a", scores: [2.5, 2, 1.5] },
      { login: "twin-b", scores: [2.5, 2, 1.5] },
      { login: "third", scores: [2, 2, 2] },
    ]);
    const a = out.find((r) => r.login === "twin-a")!;
    const b = out.find((r) => r.login === "twin-b")!;
    const c = out.find((r) => r.login === "third")!;
    expect(a.rank).toBe(1);
    expect(b.rank).toBe(1);
    expect(a.residualTieWith).toEqual(["twin-b"]);
    expect(b.residualTieWith).toEqual(["twin-a"]);
    expect(c.rank).toBe(3); // 1,1,3 — competition numbering
  });

  it("4th contribution is slack only — never changes rank", () => {
    const without = rankPortfolios([
      { login: "x", scores: [3, 2, 2] },
      { login: "y", scores: [2.9, 2.1, 2] },
    ]);
    const withFourth = rankPortfolios([
      { login: "x", scores: [3, 2, 2, 0] },
      { login: "y", scores: [2.9, 2.1, 2, 3] }, // a 4th rating exists but only top-3 count
    ]);
    // y's 4th score of 3 re-sorts INTO its top-3 (that is the slack working as
    // designed: deep pass demotes a triage darling) — construct the real claim:
    // extra scores BELOW the top-3 never matter.
    const withLowFourth = rankPortfolios([
      { login: "x", scores: [3, 2, 2, 1.9] },
      { login: "y", scores: [2.9, 2.1, 2, 1.9] },
    ]);
    expect(without.map((r) => r.login)).toEqual(withLowFourth.map((r) => r.login));
    expect(withFourth.find((r) => r.login === "y")!.portfolioScore).toBe(
      portfolioScore([3, 2.9, 2.1])
    );
  });
});

describe("rubric sanity", () => {
  it("weights sum to 1 and portfolio weights match the plan", () => {
    const sum = Object.values(rubric.dimensions).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1);
    expect(rubric.portfolioWeights).toEqual([1, 0.5, 0.25]);
    expect(rubric.funnel).toMatchObject({ shortlist: 10, publish: 5, rankOnTop: 3 });
  });
});
