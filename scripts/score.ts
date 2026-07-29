/**
 * Deterministic scoring engine. ALL arithmetic lives here (code counts,
 * LLM judges): contribution scores from rubric weights, portfolio scores,
 * provisional + final tiebreaks, boundary-tie inclusion, residual-tie
 * detection, computed-line rendering.
 *
 * CLI: npx tsx scripts/score.ts  →  reads data/analysis/{shortlist,deep-ratings}.json,
 * writes data/analysis/ranked.json, prints the ranked table + near-miss recap.
 */
import { readFileSync, writeFileSync } from "node:fs";
import type { DeepRating } from "../web/src/lib/schemas.js";
import {
  DeepRatingsFile,
  RankedFile,
  ShortlistFile,
  type RankedCandidate,
} from "./pipeline-schemas.js";
import rubric from "../rubric.json" with { type: "json" };

export const round2 = (x: number) => Math.round(x * 100) / 100;

export interface DimensionWeights {
  consequence: number;
  reach: number;
  leverage: number;
  riskReductionQuality: number;
}

/** Weighted mean of the four dimension ratings (0-3), two decimals. */
export function contributionScore(
  r: DeepRating,
  w: DimensionWeights = rubric.dimensions
): number {
  return round2(
    r.consequence.rating * w.consequence +
      r.reach.rating * w.reach +
      r.leverage.rating * w.leverage +
      r.riskReductionQuality.rating * w.riskReductionQuality
  );
}

/** best + 0.5 x second + 0.25 x third over best-first scores. Extra scores ignored. */
export function portfolioScore(scores: readonly number[]): number {
  const s = [...scores].sort((a, b) => b - a);
  const [w0 = 1, w1 = 0.5, w2 = 0.25] = rubric.portfolioWeights;
  return round2((s[0] ?? 0) * w0 + (s[1] ?? 0) * w1 + (s[2] ?? 0) * w2);
}

/** Provisional portfolio from triage significances (same shape, coarser input). */
export function provisionalScore(significances: readonly number[]): number {
  return portfolioScore(significances);
}

export function tiebreakCounts(significances: readonly number[]) {
  return {
    count5: significances.filter((s) => s === 5).length,
    count4: significances.filter((s) => s === 4).length,
    count3: significances.filter((s) => s === 3).length,
  };
}

export interface ProvisionalEntry {
  login: string;
  provisionalScore: number;
  count5: number;
  count4: number;
  count3: number;
}

/**
 * Shortlist selection: score desc, then count5/count4/count3 desc, then login
 * asc (fully deterministic). EVERYONE tied with the boundary entry on ALL keys
 * is included, even if that exceeds `size`.
 */
export function selectShortlist<T extends ProvisionalEntry>(
  entries: readonly T[],
  size: number = rubric.funnel.shortlist
): T[] {
  const key = (e: ProvisionalEntry) =>
    [e.provisionalScore, e.count5, e.count4, e.count3] as const;
  const sorted = [...entries].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    for (let i = 0; i < ka.length; i++) {
      if (ka[i] !== kb[i]) return kb[i]! - ka[i]!;
    }
    return a.login.localeCompare(b.login);
  });
  if (sorted.length <= size) return sorted;
  const boundary = sorted[size - 1]!;
  const bk = JSON.stringify(key(boundary));
  return sorted.filter(
    (e, i) => i < size || JSON.stringify(key(e)) === bk
  );
}

export interface PortfolioEntry {
  login: string;
  /** contribution scores, any order; rank uses top-3 */
  scores: readonly number[];
}

export interface RankResult {
  login: string;
  rank: number;
  portfolioScore: number;
  /** logins sharing an identical top-3 triple (final tiebreak exhausted) */
  residualTieWith: string[];
}

/**
 * Final ranking: portfolio desc, tiebreak by best/second/third contribution.
 * Identical triples = residual tie: SAME rank, flagged for human adjudication.
 * Ranks use competition numbering (1,2,2,4).
 */
export function rankPortfolios(entries: readonly PortfolioEntry[]): RankResult[] {
  const prepared = entries.map((e) => {
    const s = [...e.scores].sort((a, b) => b - a);
    return {
      login: e.login,
      triple: [s[0] ?? 0, s[1] ?? 0, s[2] ?? 0] as const,
      portfolio: portfolioScore(e.scores),
    };
  });
  prepared.sort((a, b) => {
    // PRIMARY: portfolio score (the published formula). Tiebreak: best/second/third.
    if (a.portfolio !== b.portfolio) return b.portfolio - a.portfolio;
    for (let i = 0; i < 3; i++) {
      if (a.triple[i] !== b.triple[i]) return b.triple[i]! - a.triple[i]!;
    }
    return a.login.localeCompare(b.login);
  });
  const results: RankResult[] = [];
  for (let i = 0; i < prepared.length; i++) {
    const p = prepared[i]!;
    const tripleKey = p.triple.join("|");
    const ties = prepared.filter((o) => o.triple.join("|") === tripleKey);
    const firstIdx = prepared.findIndex((o) => o.triple.join("|") === tripleKey);
    results.push({
      login: p.login,
      rank: firstIdx + 1, // competition numbering
      portfolioScore: p.portfolio,
      residualTieWith: ties.filter((o) => o.login !== p.login).map((o) => o.login),
    });
  }
  return results;
}

export function computedLine(
  portfolio: number,
  scores: readonly number[],
  bestPrNumber: number
): string {
  const s = [...scores].sort((a, b) => b - a);
  return `Portfolio ${portfolio} = ${s[0] ?? 0} (PR #${bestPrNumber}) + 0.5×${s[1] ?? 0} + 0.25×${s[2] ?? 0}`;
}

// ---------------- CLI ----------------

function main() {
  const shortlist = ShortlistFile.parse(
    JSON.parse(readFileSync("data/analysis/shortlist.json", "utf8"))
  );
  const deep = DeepRatingsFile.parse(
    JSON.parse(readFileSync("data/analysis/deep-ratings.json", "utf8"))
  );

  const entries = deep.candidates.map((c) => {
    const scores = c.ratings.map((r) => contributionScore(r));
    return { candidate: c, scores };
  });

  const ranked = rankPortfolios(
    entries.map((e) => ({ login: e.candidate.login, scores: e.scores }))
  );

  const candidates: RankedCandidate[] = ranked.map((r) => {
    const e = entries.find((x) => x.candidate.login === r.login)!;
    const sortedIdx = e.scores
      .map((s, i) => ({ s, i }))
      .sort((a, b) => b.s - a.s);
    const bestPr = e.candidate.ratings[sortedIdx[0]!.i]!.prNumber;
    return {
      login: r.login,
      association: e.candidate.association,
      rank: r.rank,
      residualTieWith: r.residualTieWith,
      portfolioScore: r.portfolioScore,
      computedLine: computedLine(r.portfolioScore, e.scores, bestPr),
      contributionScores: [...e.scores].sort((a, b) => b - a),
      reviewedCount: e.candidate.reviewedCount,
    };
  });

  const out = RankedFile.parse({
    rankedAt: new Date().toISOString(),
    candidates,
  });
  writeFileSync("data/analysis/ranked.json", JSON.stringify(out, null, 2));

  console.log("RANKED:");
  for (const c of candidates) {
    const tie = c.residualTieWith.length
      ? `  [RESIDUAL TIE with ${c.residualTieWith.join(", ")} — needs adjudication]`
      : "";
    console.log(`  ${c.rank}. ${c.login} — ${c.computedLine}${tie}`);
  }
  if (shortlist.fallback) {
    console.log("NOTE: shortlist was produced by the DETERMINISTIC FALLBACK — disclose in methodology.");
  }
  console.log(`Near-misses recorded: ${shortlist.nearMisses.length}`);
}

if (process.argv[1]?.endsWith("score.ts")) main();
