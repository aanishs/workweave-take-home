/**
 * Contracts for the analysis files exchanged between lanes (data/analysis/*).
 * Owned by the Lead. Tab D writes these shapes; score.ts/verify.ts/publish.ts
 * read them. Anything not parsing these schemas is not trusted.
 */
import { z } from "zod";
import {
  AuthorAssociation,
  DeepRating,
  GithubLogin,
  IsoTimestamp,
  PosthogUrl,
  TriageResult,
} from "../web/src/lib/schemas.js";

/** data/analysis/triage.json */
export const TriageFile = z.object({
  results: z.array(TriageResult),
  /** per-worker mean significance — drift visibility */
  workerMeans: z.record(z.string(), z.number()),
  anchorsUsed: z.array(z.number().int()).min(4).max(6),
});
export type TriageFile = z.infer<typeof TriageFile>;

/** data/analysis/shortlist.json */
export const ShortlistCandidate = z.object({
  login: GithubLogin,
  association: AuthorAssociation,
  provisionalScore: z.number().nonnegative(),
  /** deterministic tiebreak counts */
  count5: z.number().int().nonnegative(),
  count4: z.number().int().nonnegative(),
  count3: z.number().int().nonnegative(),
  /** PR numbers of the candidate's top contributions, best-first, up to 4 */
  topPrNumbers: z.array(z.number().int().positive()).min(1).max(4),
});
export const ShortlistFile = z.object({
  fallback: z.boolean(),
  candidates: z.array(ShortlistCandidate).min(5),
  nearMisses: z.array(
    z.object({
      login: GithubLogin,
      prNumber: z.number().int().positive(),
      significance: z.number().int().min(0).max(5),
      reason: z.string().min(1),
    })
  ),
});
export type ShortlistFile = z.infer<typeof ShortlistFile>;

/** data/analysis/deep-ratings.json — ONE judge across all candidates */
export const EnrichedContribution = z.object({
  prNumber: z.number().int().positive(),
  title: z.string(),
  url: PosthogUrl,
  mergedAt: IsoTimestamp,
  iterationIntensity: z.number().nonnegative().nullable(),
  negativeEvidence: z.array(
    z.object({ url: PosthogUrl, note: z.string().min(1) })
  ),
});
export const DeepRatingsFile = z.object({
  judge: z.literal("single-pass"),
  candidates: z.array(
    z.object({
      login: GithubLogin,
      association: AuthorAssociation,
      reviewedCount: z.number().int().nonnegative(),
      contributions: z.array(EnrichedContribution).min(1).max(4),
      ratings: z.array(DeepRating).min(1).max(4),
    })
  ),
});
export type DeepRatingsFile = z.infer<typeof DeepRatingsFile>;

/** data/analysis/ranked.json — score.ts output, publish.ts input */
export const RankedCandidate = z.object({
  login: GithubLogin,
  association: AuthorAssociation,
  rank: z.number().int().positive(),
  residualTieWith: z.array(GithubLogin),
  portfolioScore: z.number().nonnegative(),
  computedLine: z.string().min(1),
  contributionScores: z.array(z.number()).min(1).max(4),
  reviewedCount: z.number().int().nonnegative(),
});
export type RankedCandidate = z.infer<typeof RankedCandidate>;
export const RankedFile = z.object({
  rankedAt: IsoTimestamp,
  candidates: z.array(RankedCandidate).min(5),
});
export type RankedFile = z.infer<typeof RankedFile>;

/** data/analysis/verifier-report.json — verifier subagent output */
export const VerifierClaimVerdict = z.object({
  login: GithubLogin,
  prNumber: z.number().int().positive(),
  dimension: z.enum(["consequence", "reach", "leverage", "riskReductionQuality"]),
  supported: z.boolean(),
  note: z.string(),
});
export const VerifierReport = z.object({
  verdicts: z.array(VerifierClaimVerdict),
  labelIssues: z.array(z.object({ where: z.string(), issue: z.string() })),
  orderingFlags: z.array(z.object({ flag: z.string(), reason: z.string() })),
});
export type VerifierReport = z.infer<typeof VerifierReport>;
