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

/** data/analysis/triage.json — Tab D writes a bare array; canonicalized here. */
export const TriageFile = z
  .array(TriageResult)
  .transform((results) => ({ results }));
export type TriageFile = z.output<typeof TriageFile>;

/**
 * data/analysis/shortlist.json — accepts Tab D's on-disk field names
 * (shortlist/score/c5/c4/c3/topPrs) and canonicalizes to the Lead-side names.
 */
const RawShortlistEntry = z.object({
  login: GithubLogin,
  association: AuthorAssociation,
  score: z.number().nonnegative(),
  c5: z.number().int().nonnegative(),
  c4: z.number().int().nonnegative(),
  c3: z.number().int().nonnegative(),
  topPrs: z
    .array(
      z.object({
        prNumber: z.number().int().positive(),
        significance: z.number().int().min(0).max(5),
      })
    )
    .min(1),
});
export const ShortlistFile = z
  .object({
    fallback: z.boolean(),
    shortlist: z.array(RawShortlistEntry).min(5),
    nearMisses: z.array(
      z.object({
        login: GithubLogin,
        prNumber: z.number().int().positive(),
        significance: z.number().int().min(0).max(5),
        reason: z.string().min(1),
      })
    ),
  })
  .transform((f) => ({
    fallback: f.fallback,
    nearMisses: f.nearMisses,
    candidates: f.shortlist.map((c) => ({
      login: c.login,
      association: c.association,
      provisionalScore: c.score,
      count5: c.c5,
      count4: c.c4,
      count3: c.c3,
      topPrNumbers: c.topPrs.map((p) => p.prNumber),
    })),
  }));
export type ShortlistFile = z.output<typeof ShortlistFile>;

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
  /** judge identity string — e.g. "codex-exec/gpt-x single-prompt" */
  judge: z.string().min(1),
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
