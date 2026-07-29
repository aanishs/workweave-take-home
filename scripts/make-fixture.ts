/**
 * Generates the FIXTURE snapshot (5 plausible fake contributors), validates it
 * against the canonical schema, and writes it to data/published/ and
 * web/public/data/. Fixture builds carry fixture:true and an unmissable banner;
 * they deploy to PREVIEW URLs only, never production.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { ImpactSnapshot, type ContributorPortfolio } from "../web/src/lib/schemas.js";

const T = (s: string) => `${s}T12:00:00Z`;
const pr = (n: number) => `https://github.com/PostHog/posthog/pull/${n}`;

function contribution(
  n: number,
  title: string,
  score: number,
  ratings: [number, number, number, number],
  counterfactual?: string
) {
  const dim = (rating: number, what: string) => ({
    rating,
    justification: `[FIXTURE] ${what}`,
    evidenceUrl: pr(n),
    basis: "inference" as const,
  });
  return {
    prNumber: n,
    title: `[FIXTURE] ${title}`,
    url: pr(n),
    mergedAt: T("2026-06-15"),
    contributionScore: score,
    deepRating: {
      prNumber: n,
      consequence: dim(ratings[0], "plausible user-facing outcome"),
      reach: dim(ratings[1], "subsystem-level reach"),
      leverage: dim(ratings[2], "reusable foundation"),
      riskReductionQuality: dim(ratings[3], "reliability improvement"),
      confidence: "high" as const,
      ...(counterfactual ? { counterfactual: `[FIXTURE] ${counterfactual}` } : {}),
    },
    iterationIntensity: 1.4,
    negativeEvidence: [],
  };
}

function contributor(
  login: string,
  association: "MEMBER" | "CONTRIBUTOR",
  thesis: string,
  scores: [number, number, number],
  prBase: number
): ContributorPortfolio {
  const portfolio = +(scores[0] + 0.5 * scores[1] + 0.25 * scores[2]).toFixed(2);
  return {
    login,
    association,
    portfolioScore: portfolio,
    computedLine: `Portfolio ${portfolio} = ${scores[0]} (PR #${prBase}) + 0.5×${scores[1]} + 0.25×${scores[2]}`,
    impactThesis: `[FIXTURE] ${thesis}`,
    contributions: [
      contribution(prBase, "Rework query engine caching layer", scores[0], [3, 3, 2, 2], "query latency would remain 3x higher on large workspaces"),
      contribution(prBase + 1, "Fix session replay ingestion race", scores[1], [2, 2, 2, 3]),
      contribution(prBase + 2, "Add feature-flag local evaluation", scores[2], [2, 2, 2, 1]),
    ],
    reviewedCount: 23,
  };
}

const top5 = [
  contributor("fixture-ada", "MEMBER", "Rebuilt the query caching layer that every insight depends on", [2.75, 2.25, 1.75], 30001),
  contributor("fixture-grace", "MEMBER", "Closed the top reliability gaps in session replay ingestion", [2.5, 2.25, 1.75], 30011),
  contributor("fixture-alan", "CONTRIBUTOR", "Shipped local feature-flag evaluation used by every SDK", [2.5, 2.0, 1.5], 30021),
  contributor("fixture-edsger", "MEMBER", "Simplified the most volatile area of the pipeline codebase", [2.25, 2.0, 1.5], 30031),
  contributor("fixture-barbara", "MEMBER", "Landed the abstraction that unblocked three product teams", [2.25, 1.75, 1.5], 30041),
];

const snapshot = {
  schemaVersion: "1.0" as const,
  fixture: true,
  generatedAt: T("2026-07-28"),
  repo: "PostHog/posthog" as const,
  window: { cutoff: T("2026-04-29"), runStartedAt: T("2026-07-28") },
  counts: {
    preExclusionLocal: 2000,
    searchCount: 2000,
    analyzed: 1780,
    botPrsExcluded: 210,
    ghostPrs: 10,
    triaged: 1780,
    deepRated: 10,
  },
  reconciliationQuery:
    "repo:PostHog/posthog is:pr is:merged merged:2026-04-29T12:00:00Z..2026-07-28T12:00:00Z",
  usedFallbackShortlist: false,
  exclusions: [
    { login: "posthog-bot", reason: "GitHub actor type Bot", prCount: 150 },
    { login: "dependabot", reason: "GitHub actor type Bot", prCount: 60 },
  ],
  rubric: {
    version: "1.0",
    dimensions: { consequence: 0.25, reach: 0.25, leverage: 0.25, riskReductionQuality: 0.25 },
    portfolioWeights: [1, 0.5, 0.25],
    contributionScoreFormula:
      "weighted mean of the four dimension ratings (0-3), two decimals",
    portfolioFormula: "best contribution + 0.5 x second + 0.25 x third (range 0-5.25)",
  },
  top5,
  nextConsidered: [
    { login: "fixture-donald", portfolioScore: 3.19, bestPrUrl: pr(30051) },
    { login: "fixture-margaret", portfolioScore: 3.06, bestPrUrl: pr(30052) },
    { login: "fixture-john", portfolioScore: 2.94, bestPrUrl: pr(30053) },
    { login: "fixture-tim", portfolioScore: 2.81, bestPrUrl: pr(30054) },
    { login: "fixture-radia", portfolioScore: 2.69, bestPrUrl: pr(30055) },
  ],
  signalsNotScored: [
    { signal: "Line-level code survival", wouldMeasure: "did the code persist or get overwritten", whyExcluded: "blame archaeology exceeds budget; false 'overwritten' tags are worse than none" },
    { signal: "Repo-wide churn scoring", wouldMeasure: "rework as a mechanical score", whyExcluded: "cannot distinguish healthy iteration from thrash without validation" },
    { signal: "Issue-thread stewardship", wouldMeasure: "clarification and triage labor", whyExcluded: "not attributable to a rankable unit in this pipeline" },
    { signal: "Review stewardship as a ranked lane", wouldMeasure: "review depth and influence", whyExcluded: "requires review-thread analysis over all PRs; top future signal" },
    { signal: "AI-assistance attribution", wouldMeasure: "human vs AI authorship", whyExcluded: "not observable in public data" },
    { signal: "Streaks / consistency gamification", wouldMeasure: "activity cadence", whyExcluded: "volume metrics wearing a fun hat — the family this methodology rejects" },
  ],
  methodologyNote:
    "GitHub-observable impact, not total performance. Every merged PR in the frozen 90-day window was individually triaged against anchored examples; the top 10 contributors were deep-rated on cited evidence by a single judge; 5 published. Association is not employment.",
};

const parsed = ImpactSnapshot.parse(snapshot);
mkdirSync("data/published", { recursive: true });
mkdirSync("web/public/data", { recursive: true });
const json = JSON.stringify(parsed, null, 2);
writeFileSync("data/published/impact.snapshot.json", json);
writeFileSync("web/public/data/impact.snapshot.json", json);
console.log(
  `FIXTURE OK: schema-valid, ${json.length} bytes, top5=${parsed.top5.length}, nextConsidered=${parsed.nextConsidered.length}`
);
