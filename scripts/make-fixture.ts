/**
 * Generates the FIXTURE snapshot (5 plausible fake contributors), validates it
 * against the canonical schema, and writes it to data/published/ and
 * web/public/data/. Fixture builds carry fixture:true and an unmissable banner;
 * they deploy to PREVIEW URLs only, never production.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { ImpactSnapshot, type ContributorPortfolio } from "../web/src/lib/schemas.js";

const T = (s: string) => `${s}T12:00:00Z`;
const pr = (n: number) => `https://github.com/PostHog/posthog/pull/${n}`;
const round2 = (x: number) => Math.round(x * 100) / 100;

/** contributionScore is COMPUTED from ratings — never asserted (adverse P1 fix). */
function contribution(
  n: number,
  title: string,
  ratings: [number, number, number, number],
  counterfactual?: string
) {
  const dim = (rating: number, what: string, url: string = pr(n)) => ({
    rating,
    justification: `[FIXTURE] ${what}`,
    evidenceUrl: url,
    basis: "inference" as const,
  });
  const score = round2((ratings[0] + ratings[1] + ratings[2] + ratings[3]) / 4);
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
      // cites a DIFFERENT PR (a follow-up) — exercises the evidence-pill dedup rule
      riskReductionQuality: dim(ratings[3], "reliability improvement", pr(n + 100)),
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
  rank: number,
  thesis: string,
  ratingSets: [number, number, number, number][],
  prBase: number
): ContributorPortfolio {
  const contributions = [
    contribution(prBase, "Rework query engine caching layer", ratingSets[0]!, "query latency would remain 3x higher on large workspaces"),
    contribution(prBase + 1, "Fix session replay ingestion race", ratingSets[1]!),
    contribution(prBase + 2, "Add feature-flag local evaluation", ratingSets[2]!),
  ].sort((a, b) => b.contributionScore - a.contributionScore);
  const [s0, s1, s2] = contributions.map((c) => c.contributionScore);
  const portfolio = round2((s0 ?? 0) + 0.5 * (s1 ?? 0) + 0.25 * (s2 ?? 0));
  return {
    login,
    association,
    rank,
    portfolioScore: portfolio,
    computedLine: `Portfolio ${portfolio} = ${s0} (PR #${contributions[0]!.prNumber}) + 0.5×${s1} + 0.25×${s2}`,
    impactThesis: `[FIXTURE] ${thesis}`,
    contributions,
    reviewedCount: 23,
  };
}

const top5 = [
  contributor("fixture-ada", "MEMBER", 1, "Rebuilt the query caching layer that every insight depends on", [[3, 3, 3, 2], [3, 2, 2, 2], [2, 2, 2, 1]], 30001),
  contributor("fixture-grace", "MEMBER", 2, "Closed the top reliability gaps in session replay ingestion", [[3, 3, 2, 2], [2, 2, 2, 3], [2, 2, 2, 1]], 30011),
  contributor("fixture-alan", "CONTRIBUTOR", 3, "Shipped local feature-flag evaluation used by every SDK", [[3, 2, 3, 1], [2, 2, 2, 2], [2, 1, 2, 1]], 30021),
  contributor("fixture-edsger", "MEMBER", 4, "Simplified the most volatile area of the pipeline codebase", [[2, 3, 2, 2], [2, 2, 2, 2], [2, 1, 1, 1]], 30031),
  contributor("fixture-barbara", "MEMBER", 5, "Landed the abstraction that unblocked three product teams", [[2, 2, 3, 2], [2, 2, 1, 2], [1, 2, 2, 1]], 30041),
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
    /** Unit: CONTRIBUTIONS deep-rated (10 candidates x 4 = 40; adverse P1 fix). */
    deepRated: 40,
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
  churnGraph: {
    disclaimer:
      "Deterministic git-blame attribution only. Superseded code is USUALLY healthy iteration or a planned direction change — this graph is uninterpreted and does not affect any ranking.",
    topEdges: [
      { byPr: 30011, byAuthor: "fixture-grace", ofPr: 30001, ofAuthor: "fixture-ada", lines: 340 },
      { byPr: 30021, byAuthor: "fixture-alan", ofPr: 30001, ofAuthor: "fixture-ada", lines: 120 },
      { byPr: 30031, byAuthor: "fixture-edsger", ofPr: 30012, ofAuthor: "fixture-grace", lines: 85 },
      { byPr: 30041, byAuthor: "fixture-barbara", ofPr: 30022, ofAuthor: "fixture-alan", lines: 60 },
      { byPr: 30012, byAuthor: "fixture-grace", ofPr: 30032, ofAuthor: "fixture-edsger", lines: 45 },
    ],
    authorPairs: [
      { pair: "fixture-grace→fixture-ada", lines: 340 },
      { pair: "fixture-alan→fixture-ada", lines: 120 },
      { pair: "fixture-edsger→fixture-grace", lines: 85 },
    ],
    selfIterationLines: 4210,
    totalEdges: 512,
  },
  pulse: {
    busiestDay: { date: "2026-06-16", merged: 318 },
    quietestDay: { date: "2026-05-24", merged: 4 },
    busiestHourUtc: { hour: 14, merged: 874 },
    largestPr: { number: 30001, url: pr(30001), additions: 117000, deletions: 34000, title: "[FIXTURE] monster refactor" },
    medianHoursToMerge: 13.3,
    longestOpenMerged: { number: 30002, url: pr(30002), days: 119, title: "[FIXTURE] one-line docs fix, 119 days" },
    topBot: { login: "posthog-bot", prsExcluded: 150 },
  },
};

// CLOBBER GUARD (adverse P1 fix, fail-CLOSED): only an explicit fixture:true
// file may be overwritten. Real, legacy, malformed, or marker-less data refuses.
for (const p of ["data/published/impact.snapshot.json", "web/public/data/impact.snapshot.json"]) {
  if (existsSync(p)) {
    let overwritable = false;
    try {
      const existing: unknown = JSON.parse(readFileSync(p, "utf8"));
      overwritable =
        typeof existing === "object" &&
        existing !== null &&
        (existing as { fixture?: unknown }).fixture === true;
    } catch {
      overwritable = false; // malformed = not provably fixture = refuse
    }
    if (!overwritable) {
      throw new Error(
        `REFUSING to overwrite ${p}: not provably fixture data (fixture !== true).`
      );
    }
  }
}

const parsed = ImpactSnapshot.parse(snapshot);
mkdirSync("data/published", { recursive: true });
mkdirSync("web/public/data", { recursive: true });
const json = JSON.stringify(parsed, null, 2);
writeFileSync("data/published/impact.snapshot.json", json);
writeFileSync("web/public/data/impact.snapshot.json", json);
console.log(
  `FIXTURE OK: schema-valid, ${json.length} bytes, top5=${parsed.top5.length}, nextConsidered=${parsed.nextConsidered.length}`
);
