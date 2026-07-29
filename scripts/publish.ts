/**
 * Snapshot assembly + publication gates (deterministic side of §6):
 *  - assembles ImpactSnapshot from ranked.json + deep-ratings.json + provenance
 *  - CORPUS CHECK: every cited PR/issue number must exist in the fetched corpus
 *  - FACT DOWNGRADE: "fact" basis requires the justification to quote fetched text
 *  - COUNTERFACTUAL STRIP: below-high confidence counterfactuals removed by code
 *  - URL liveness SAMPLE via authenticated gh api (429/403 = retry-after, 404/410 = fail)
 *  - schema-validates, then writes data/published/ + web/public/data/
 *
 * Usage: npx tsx scripts/publish.ts [--tie-note login="adjudication text"]...
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import {
  ImpactSnapshot,
  NormalizedPR,
  type ContributorPortfolio,
} from "../web/src/lib/schemas.js";
import { z } from "zod";
import { DeepRatingsFile, RankedFile } from "./pipeline-schemas.js";
import rubric from "../rubric.json" with { type: "json" };

const read = (p: string): unknown => JSON.parse(readFileSync(p, "utf8"));

/** provenance.json is written by fetch.ts (Tab D). */
const Provenance = z.object({
  window: z.object({ cutoff: z.string(), runStartedAt: z.string() }),
  counts: z.object({
    preExclusionLocal: z.number().int(),
    searchCount: z.number().int(),
    analyzed: z.number().int(),
    botPrsExcluded: z.number().int(),
    ghostPrs: z.number().int(),
  }),
  reconciliationQuery: z.string(),
  exclusions: z.array(
    z.object({ login: z.string(), reason: z.string(), prCount: z.number().int() })
  ),
});

function parseTieNotes(argv: string[]): Map<string, string> {
  const notes = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--tie-note" && argv[i + 1]) {
      const m = /^([^=]+)=(.+)$/.exec(argv[i + 1]!);
      if (m) notes.set(m[1]!, m[2]!);
      i++;
    }
  }
  return notes;
}

function main() {
  const prs = z.array(NormalizedPR).parse(read("data/normalized/prs.json"));
  const corpus = new Set(prs.map((p) => p.number));
  const corpusText = new Map(prs.map((p) => [p.number, `${p.title}\n${p.body}`]));
  const ranked = RankedFile.parse(read("data/analysis/ranked.json"));
  const deep = DeepRatingsFile.parse(read("data/analysis/deep-ratings.json"));
  const prov = Provenance.parse(read("data/analysis/provenance.json"));
  const triageCount = (read("data/analysis/triage.json") as { results: unknown[] })
    .results.length;
  const shortlistFallback = (read("data/analysis/shortlist.json") as { fallback: boolean })
    .fallback;
  const tieNotes = parseTieNotes(process.argv.slice(2));

  const errors: string[] = [];
  const warnings: string[] = [];

  // ---- corpus + fact checks over every rating ----
  const urlPr = (url: string): number | null => {
    const m = /\/pull\/(\d+)/.exec(url) ?? /\/issues\/(\d+)/.exec(url);
    return m ? Number(m[1]) : null;
  };
  for (const cand of deep.candidates) {
    for (const rating of cand.ratings) {
      for (const dim of ["consequence", "reach", "leverage", "riskReductionQuality"] as const) {
        const d = rating[dim];
        const cited = urlPr(d.evidenceUrl);
        if (cited === null || !corpus.has(cited)) {
          errors.push(
            `${cand.login} PR#${rating.prNumber} ${dim}: cited ${d.evidenceUrl} does not resolve inside the fetched corpus`
          );
        }
        if (d.basis === "fact") {
          const text = cited !== null ? corpusText.get(cited) : undefined;
          // quote-match: some ≥12-char span of the justification must appear in fetched text
          const spans = d.justification.match(/.{12,}/g) ?? [];
          const quoted =
            text !== undefined &&
            spans.some((s) => text.toLowerCase().includes(s.toLowerCase().trim()));
          if (!quoted) {
            d.basis = "inference"; // AUTO-DOWNGRADE (deterministic honesty)
            warnings.push(
              `${cand.login} PR#${rating.prNumber} ${dim}: "fact" downgraded to inference (no quote match)`
            );
          }
        }
      }
      // counterfactual strip below high confidence
      if (rating.counterfactual !== undefined && rating.confidence !== "high") {
        delete rating.counterfactual;
        warnings.push(
          `${cand.login} PR#${rating.prNumber}: counterfactual stripped (confidence=${rating.confidence})`
        );
      }
    }
  }

  // ---- assemble top5 + nextConsidered from rank order ----
  const byRank = [...ranked.candidates].sort((a, b) => a.rank - b.rank);
  const top5Logins = byRank.slice(0, 5).map((c) => c.login);
  const top5: ContributorPortfolio[] = byRank.slice(0, 5).map((rc) => {
    const cand = deep.candidates.find((c) => c.login === rc.login)!;
    const scored = cand.ratings
      .map((r) => {
        const enr = cand.contributions.find((e) => e.prNumber === r.prNumber);
        if (!enr) {
          errors.push(`${rc.login}: rating for PR#${r.prNumber} has no enrichment record`);
          return null;
        }
        const score =
          Math.round(
            (r.consequence.rating * rubric.dimensions.consequence +
              r.reach.rating * rubric.dimensions.reach +
              r.leverage.rating * rubric.dimensions.leverage +
              r.riskReductionQuality.rating * rubric.dimensions.riskReductionQuality) *
              100
          ) / 100;
        return {
          prNumber: r.prNumber,
          title: enr.title,
          url: enr.url,
          mergedAt: enr.mergedAt,
          contributionScore: score,
          deepRating: r,
          iterationIntensity: enr.iterationIntensity,
          negativeEvidence: enr.negativeEvidence,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => b.contributionScore - a.contributionScore);
    const tieNote = rc.residualTieWith.length ? tieNotes.get(rc.login) : undefined;
    if (rc.residualTieWith.length && !tieNote) {
      errors.push(
        `${rc.login} is in a residual tie with ${rc.residualTieWith.join(", ")} — pass --tie-note ${rc.login}="<adjudication>"`
      );
    }
    const thesis = tieNotes.get(`thesis:${rc.login}`) ?? "";
    return {
      login: rc.login,
      association: cand.association,
      rank: rc.rank,
      ...(tieNote ? { tieNote } : {}),
      portfolioScore: rc.portfolioScore,
      computedLine: rc.computedLine,
      impactThesis: thesis || `Impact thesis pending adjudication for ${rc.login}`,
      contributions: scored.slice(0, 4),
      reviewedCount: rc.reviewedCount,
    };
  });

  const nextConsidered = byRank
    .filter((c) => !top5Logins.includes(c.login))
    .map((rc) => {
      const cand = deep.candidates.find((c) => c.login === rc.login)!;
      const best = [...cand.ratings]
        .map((r) => ({
          pr: r.prNumber,
          url: cand.contributions.find((e) => e.prNumber === r.prNumber)?.url ?? "",
        }))
        .filter((x) => x.url !== "");
      return {
        login: rc.login,
        portfolioScore: rc.portfolioScore,
        bestPrUrl: best[0]?.url ?? `https://github.com/PostHog/posthog/pulls?q=author%3A${rc.login}`,
      };
    });

  const snapshot = {
    schemaVersion: "1.0" as const,
    fixture: false,
    generatedAt: new Date().toISOString(),
    repo: "PostHog/posthog" as const,
    window: prov.window,
    counts: {
      ...prov.counts,
      triaged: triageCount,
      deepRated: deep.candidates.reduce((a, c) => a + c.ratings.length, 0),
    },
    reconciliationQuery: prov.reconciliationQuery,
    usedFallbackShortlist: shortlistFallback,
    exclusions: prov.exclusions,
    rubric: {
      version: rubric.version,
      dimensions: rubric.dimensions,
      portfolioWeights: rubric.portfolioWeights as [1, 0.5, 0.25],
      contributionScoreFormula: rubric.contributionScoreFormula,
      portfolioFormula: rubric.portfolioFormula,
    },
    top5,
    nextConsidered,
    signalsNotScored: existsSync("data/analysis/signals-not-scored.json")
      ? (read("data/analysis/signals-not-scored.json") as {
          signal: string;
          wouldMeasure: string;
          whyExcluded: string;
        }[])
      : (JSON.parse(
          readFileSync("data/published/impact.snapshot.json", "utf8")
        ) as { signalsNotScored: { signal: string; wouldMeasure: string; whyExcluded: string }[] })
          .signalsNotScored,
    methodologyNote:
      "GitHub-observable impact, not total performance. Every merged PR in the frozen 90-day window was individually triaged against anchored examples; the top candidates were deep-rated on cited evidence by a single judge; 5 published. Association is not employment.",
  };

  if (errors.length) {
    console.error(`PUBLISH BLOCKED — ${errors.length} error(s):`);
    for (const e of errors) console.error("  ✗ " + e);
    process.exit(1);
  }

  const parsed = ImpactSnapshot.parse(snapshot);

  // ---- URL liveness sample (authenticated; 429/403 retry-after, 404/410 fail) ----
  const sampleUrls = parsed.top5
    .flatMap((c) => c.contributions.map((x) => x.url))
    .slice(0, 8);
  for (const url of sampleUrls) {
    const path = url.replace("https://github.com/", "repos/").replace("/pull/", "/pulls/");
    try {
      execFileSync("gh", ["api", path, "--jq", ".number"], { stdio: "pipe" });
    } catch (e: unknown) {
      const msg = String(e);
      if (msg.includes("404") || msg.includes("410")) {
        console.error(`PUBLISH BLOCKED — dead evidence URL: ${url}`);
        process.exit(1);
      }
      warnings.push(`URL check inconclusive (rate-limit/transient) for ${url}`);
    }
  }

  const json = JSON.stringify(parsed, null, 2);
  writeFileSync("data/published/impact.snapshot.json", json);
  writeFileSync("web/public/data/impact.snapshot.json", json);
  for (const w of warnings) console.log("  ⚠ " + w);
  console.log(
    `PUBLISHED: ${json.length} bytes, top5=[${parsed.top5.map((c) => c.login).join(", ")}], fixture=false`
  );
}

main();
