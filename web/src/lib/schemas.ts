/**
 * Canonical Zod schemas — the single source of truth for every boundary in the
 * pipeline. Lives inside the web build root so Vercel can always resolve it;
 * pipeline scripts import from here (tsx resolves across directories).
 *
 * Rule: any value crossing a process/file/API/agent boundary is `unknown`
 * until parsed by one of these schemas.
 */
import { z } from "zod";

// ---------- shared primitives ----------

export const GithubLogin = z.string().min(1);
export const IsoTimestamp = z.string().datetime({ offset: true });
export const GithubUrl = z.string().url().startsWith("https://github.com/");
/** Evidence must point INTO the analyzed repo (corpus membership re-checked at publish). */
export const PosthogUrl = z
  .string()
  .url()
  .startsWith("https://github.com/PostHog/posthog/");

export const AuthorAssociation = z.enum([
  "MEMBER",
  "OWNER",
  "COLLABORATOR",
  "CONTRIBUTOR",
  "FIRST_TIME_CONTRIBUTOR",
  "FIRST_TIMER",
  "MANNEQUIN",
  "NONE",
]);

/** Author is NULLABLE: deleted ("ghost") accounts appear as null authors. */
export const PrAuthor = z
  .object({
    login: GithubLogin,
    /** GitHub actor typename: User | Bot | Organization | Mannequin */
    type: z.string(),
    association: AuthorAssociation,
  })
  .nullable();

// ---------- Pass A: NormalizedPR ----------

export const NormalizedPR = z.object({
  number: z.number().int().positive(),
  nodeId: z.string().min(1),
  url: GithubUrl,
  title: z.string(),
  /** May be empty; treated as untrusted text everywhere it is shown to a model. */
  body: z.string(),
  author: PrAuthor,
  createdAt: IsoTimestamp,
  updatedAt: IsoTimestamp,
  mergedAt: IsoTimestamp,
  labels: z.array(z.string()),
  /** Context only — never rank inputs. */
  additions: z.number().int().nonnegative(),
  deletions: z.number().int().nonnegative(),
  changedFiles: z.number().int().nonnegative(),
  reviewCount: z.number().int().nonnegative(),
  closingIssuesCount: z.number().int().nonnegative(),
});
export type NormalizedPR = z.infer<typeof NormalizedPR>;

// ---------- Triage ----------

export const TriageResult = z.object({
  prNumber: z.number().int().positive(),
  /** 0-5 against the anchored examples embedded in every triage prompt. */
  significance: z.number().int().min(0).max(5),
  reason: z.string().min(1),
});
export type TriageResult = z.infer<typeof TriageResult>;

// ---------- Deep rating ----------

export const DimensionKey = z.enum([
  "consequence",
  "reach",
  "leverage",
  "riskReductionQuality",
]);
export type DimensionKey = z.infer<typeof DimensionKey>;

export const DimensionRating = z.object({
  rating: z.number().int().min(0).max(3),
  /** One-line justification; required — a rating without one is invalid. */
  justification: z.string().min(1),
  /** Must resolve inside the fetched corpus (checked mechanically at publish). */
  evidenceUrl: PosthogUrl,
  /** fact requires corpus + quote-match checks; otherwise auto-downgraded. */
  basis: z.enum(["fact", "inference"]),
});
export type DimensionRating = z.infer<typeof DimensionRating>;

export const Confidence = z.enum(["low", "medium", "high"]);

export const DeepRating = z.object({
  prNumber: z.number().int().positive(),
  consequence: DimensionRating,
  reach: DimensionRating,
  leverage: DimensionRating,
  riskReductionQuality: DimensionRating,
  confidence: Confidence,
  /** Only emitted at high confidence; publish.ts STRIPS (not rejects) below-high. */
  counterfactual: z.string().min(1).optional(),
});
export type DeepRating = z.infer<typeof DeepRating>;

// ---------- Portfolio / contributor ----------

export const RatedContribution = z
  .object({
    prNumber: z.number().int().positive(),
    title: z.string(),
    url: PosthogUrl,
    mergedAt: IsoTimestamp,
    /** Weighted mean of the four dimension ratings, two decimals, range 0-3. */
    contributionScore: z.number().min(0).max(3),
    deepRating: DeepRating,
    /** sum(per-commit additions) / net additions; null = n/a (zero denominator). */
    iterationIntensity: z.number().nonnegative().nullable(),
    /** Explicitly attributed reverts / follow-up fixes only. */
    negativeEvidence: z.array(
      z.object({ url: PosthogUrl, note: z.string().min(1) })
    ),
  })
  .superRefine((c, ctx) => {
    // Cross-object PR identity: rating, URL, and contribution must agree.
    if (c.deepRating.prNumber !== c.prNumber) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `deepRating.prNumber ${c.deepRating.prNumber} != contribution prNumber ${c.prNumber}`,
      });
    }
    if (!c.url.endsWith(`/pull/${c.prNumber}`)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `url ${c.url} is not the canonical pull URL for PR #${c.prNumber}`,
      });
    }
    // contributionScore must equal the equal-weighted mean of ratings (±0.01).
    const mean =
      (c.deepRating.consequence.rating +
        c.deepRating.reach.rating +
        c.deepRating.leverage.rating +
        c.deepRating.riskReductionQuality.rating) /
      4;
    if (Math.abs(c.contributionScore - mean) > 0.011) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `contributionScore ${c.contributionScore} != dimension mean ${mean.toFixed(2)}`,
      });
    }
  });
export type RatedContribution = z.infer<typeof RatedContribution>;

export const ContributorPortfolio = z
  .object({
    login: GithubLogin,
    association: AuthorAssociation,
    /** 1-based published rank; equal rank = explicit tie (adjudicated on the record). */
    rank: z.number().int().positive(),
    /** Present ONLY when rank is shared — the human adjudication note. */
    tieNote: z.string().min(1).optional(),
    /** Portfolio = best + 0.5 x second + 0.25 x third. Range 0-5.25. */
    portfolioScore: z.number().min(0).max(5.25),
    /** Rendered verbatim: "Portfolio 2.31 = 2.6 (PR #123) + 0.5x2.1 + 0.25x1.9" */
    computedLine: z.string().min(1),
    impactThesis: z.string().min(1),
    /** Ordered best-first; rank uses the top 3, a 4th may exist as slack. */
    contributions: z.array(RatedContribution).min(1).max(4),
    /** "reviewed N of the window's merged PRs" — context, never rank input. */
    reviewedCount: z.number().int().nonnegative(),
  })
  .superRefine((p, ctx) => {
    // Portfolio arithmetic: best + 0.5*second + 0.25*third over best-first order.
    const s = p.contributions.map((c) => c.contributionScore);
    const sorted = [...s].sort((a, b) => b - a);
    if (s.slice(0, 3).some((v, i) => v !== sorted[i])) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "contributions are not ordered best-first by contributionScore",
      });
    }
    const expected =
      (sorted[0] ?? 0) + 0.5 * (sorted[1] ?? 0) + 0.25 * (sorted[2] ?? 0);
    if (Math.abs(p.portfolioScore - expected) > 0.011) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `portfolioScore ${p.portfolioScore} != computed ${expected.toFixed(2)}`,
      });
    }
    // No duplicate PRs inside one portfolio.
    if (new Set(p.contributions.map((c) => c.prNumber)).size !== p.contributions.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "duplicate PR in portfolio" });
    }
  });
export type ContributorPortfolio = z.infer<typeof ContributorPortfolio>;

// ---------- Snapshot ----------

export const NextConsidered = z.object({
  login: GithubLogin,
  portfolioScore: z.number().min(0).max(5.25),
  bestPrUrl: GithubUrl,
});

export const ExcludedAccount = z.object({
  login: GithubLogin,
  reason: z.string().min(1),
  prCount: z.number().int().positive(),
});

export const SignalNotScored = z.object({
  signal: z.string().min(1),
  wouldMeasure: z.string().min(1),
  whyExcluded: z.string().min(1),
});

export const ImpactSnapshot = z.object({
  schemaVersion: z.literal("1.0"),
  /** True ONLY in fixture builds; the UI renders an unmissable banner. */
  fixture: z.boolean(),
  generatedAt: IsoTimestamp,
  repo: z.literal("PostHog/posthog"),
  window: z.object({ cutoff: IsoTimestamp, runStartedAt: IsoTimestamp }),
  counts: z.object({
    /** Pre-exclusion unique merged PRs (what reconciliation compares). */
    preExclusionLocal: z.number().int().nonnegative(),
    /** GitHub Search issueCount for the identical ISO window. */
    searchCount: z.number().int().nonnegative(),
    /** PRs analyzed after exclusions (what the header shows). */
    analyzed: z.number().int().nonnegative(),
    botPrsExcluded: z.number().int().nonnegative(),
    ghostPrs: z.number().int().nonnegative(),
    triaged: z.number().int().nonnegative(),
    deepRated: z.number().int().nonnegative(),
  }),
  /** The exact Search query used for reconciliation — provenance. */
  reconciliationQuery: z.string().min(1),
  usedFallbackShortlist: z.boolean(),
  exclusions: z.array(ExcludedAccount),
  /** Echo of rubric.json so the UI renders formulas/weights from data — strict shape. */
  rubric: z.object({
    version: z.string(),
    dimensions: z
      .object({
        consequence: z.number(),
        reach: z.number(),
        leverage: z.number(),
        riskReductionQuality: z.number(),
      })
      .refine(
        (d) => Math.abs(d.consequence + d.reach + d.leverage + d.riskReductionQuality - 1) < 1e-9,
        { message: "dimension weights must sum to 1" }
      ),
    portfolioWeights: z.tuple([z.literal(1), z.literal(0.5), z.literal(0.25)]),
    contributionScoreFormula: z.string(),
    portfolioFormula: z.string(),
  }),
  top5: z.array(ContributorPortfolio).length(5),
  nextConsidered: z.array(NextConsidered),
  signalsNotScored: z.array(SignalNotScored),
  methodologyNote: z.string().min(1),
}).superRefine((s, ctx) => {
  // Count arithmetic must reconcile inside the snapshot itself.
  const { preExclusionLocal, analyzed, botPrsExcluded, ghostPrs, triaged } = s.counts;
  if (preExclusionLocal !== analyzed + botPrsExcluded + ghostPrs) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `counts: preExclusionLocal ${preExclusionLocal} != analyzed ${analyzed} + bots ${botPrsExcluded} + ghosts ${ghostPrs}`,
    });
  }
  if (triaged > analyzed) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "triaged > analyzed" });
  }
  const exclSum = s.exclusions.reduce((a, e) => a + e.prCount, 0);
  if (exclSum !== botPrsExcluded) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `exclusions sum ${exclSum} != botPrsExcluded ${botPrsExcluded}`,
    });
  }
  // Identity integrity: unique logins, published/next-considered disjoint, unique PRs globally.
  const logins = s.top5.map((c) => c.login.toLowerCase());
  if (new Set(logins).size !== logins.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "duplicate login in top5" });
  }
  const nextLogins = new Set(s.nextConsidered.map((c) => c.login.toLowerCase()));
  if (logins.some((l) => nextLogins.has(l))) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "top5 and nextConsidered overlap",
    });
  }
  const allPrs = s.top5.flatMap((c) => c.contributions.map((x) => x.prNumber));
  if (new Set(allPrs).size !== allPrs.length) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "a PR is attributed to more than one published contributor",
    });
  }
  // Ranks: exactly 1..5 with ties only as explicit equal ranks + tieNote.
  const ranks = s.top5.map((c) => c.rank).sort((a, b) => a - b);
  if (ranks[0] !== 1 || ranks.some((r) => r > 5)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "top5 ranks must span 1..5" });
  }
  for (const c of s.top5) {
    const shared = s.top5.filter((o) => o.rank === c.rank).length > 1;
    if (shared && !c.tieNote) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `rank ${c.rank} is tied but ${c.login} has no tieNote adjudication`,
      });
    }
  }
});
export type ImpactSnapshot = z.infer<typeof ImpactSnapshot>;
