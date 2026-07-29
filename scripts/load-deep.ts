/**
 * Composes Tab D's on-disk outputs (deep-ratings.json bare list + enriched.json)
 * into the canonical DeepRatingsFile shape. Single entry point for score.ts,
 * verify.ts, and publish.ts — validation happens here, once.
 */
import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import { AuthorAssociation, DeepRating, GithubLogin, PosthogUrl } from "../web/src/lib/schemas.js";
import { DeepRatingsFile } from "./pipeline-schemas.js";

const RawDeep = z.array(
  z.object({
    login: GithubLogin,
    association: AuthorAssociation,
    reviewedCount: z.number().int().nonnegative(),
    flagged: z.boolean(),
    ratings: z.array(DeepRating).min(1).max(4),
  })
);

const RawEnriched = z.array(
  z.object({
    login: GithubLogin,
    contributions: z.array(
      z.object({
        prNumber: z.coerce.number().int().positive(),
        title: z.string(),
        url: PosthogUrl,
        mergedAt: z.string(),
        iterationIntensity: z.coerce.number().nonnegative().nullable().catch(null),
        negativeEvidenceCandidates: z
          .array(z.object({ url: PosthogUrl, note: z.string().min(1) }))
          .catch([]),
      })
    ),
  })
);

const RatingOverride = z.object({
  login: GithubLogin,
  prNumber: z.number().int(),
  dimension: z.enum(["consequence", "reach", "leverage", "riskReductionQuality"]),
  from: z.number().int().min(0).max(3),
  to: z.number().int().min(0).max(3),
  reason: z.string().min(10),
  source: z.string().min(1),
});

export function loadDeepRatings(): DeepRatingsFile {
  const deep = RawDeep.parse(JSON.parse(readFileSync("data/analysis/deep-ratings.json", "utf8")));
  // Adjudicated rating overrides (verifier + adverse review, human-delegated).
  // Auditable: each carries from/to/reason/source; applied only if `from` matches.
  if (existsSync("data/analysis/rating-overrides.json")) {
    const overrides = z
      .array(RatingOverride)
      .parse(JSON.parse(readFileSync("data/analysis/rating-overrides.json", "utf8")));
    for (const o of overrides) {
      const cand = deep.find((c) => c.login === o.login);
      const rating = cand?.ratings.find((r) => r.prNumber === o.prNumber);
      if (!rating) throw new Error(`override target missing: ${o.login} PR#${o.prNumber}`);
      const dim = rating[o.dimension];
      if (dim.rating !== o.from) {
        throw new Error(
          `override stale: ${o.login} PR#${o.prNumber} ${o.dimension} is ${dim.rating}, expected ${o.from}`
        );
      }
      dim.rating = o.to;
      dim.justification = `${dim.justification} [ADJUDICATED ${o.from}→${o.to}: ${o.reason}]`;
    }
  }
  const enriched = RawEnriched.parse(
    JSON.parse(readFileSync("data/analysis/enriched.json", "utf8"))
  );
  const flagged = deep.filter((c) => c.flagged);
  if (flagged.length) {
    throw new Error(`flagged candidates present: ${flagged.map((c) => c.login).join(", ")}`);
  }
  const enrichedBy = new Map(enriched.map((e) => [e.login, e.contributions]));
  return DeepRatingsFile.parse({
    judge: "codex-exec read-only, one call per candidate, byte-identical 2.9KB anchored rubric",
    candidates: deep.map((c) => {
      const contribs = enrichedBy.get(c.login) ?? [];
      const ratedPrs = new Set(c.ratings.map((r) => r.prNumber));
      return {
        login: c.login,
        association: c.association,
        reviewedCount: c.reviewedCount,
        contributions: contribs
          .filter((e) => ratedPrs.has(e.prNumber))
          .map((e) => ({
            prNumber: e.prNumber,
            title: e.title,
            url: e.url,
            mergedAt: e.mergedAt,
            iterationIntensity: e.iterationIntensity,
            negativeEvidence: e.negativeEvidenceCandidates,
          })),
        ratings: c.ratings,
      };
    }),
  });
}
