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
import {
  DeepRatingsFile,
  RankedFile,
  ShortlistFile,
  TriageFile,
  VerifierReport,
} from "./pipeline-schemas.js";
import { loadDeepRatings } from "./load-deep.js";
import { contributionScore, portfolioScore, rankPortfolios } from "./score.js";
import rubric from "../rubric.json" with { type: "json" };

/** data/analysis/adjudications.json — human decisions on verifier flags. */
const Adjudications = z.array(
  z.object({
    login: z.string(),
    prNumber: z.number().int(),
    dimension: z.string(),
    decision: z.enum(["accepted", "struck", "fixed"]),
    reason: z.string().min(1),
  })
);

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
  const deep = loadDeepRatings();
  const prov = Provenance.parse(read("data/analysis/provenance.json"));
  const triageCount = TriageFile.parse(read("data/analysis/triage.json")).results
    .length;
  const tieNotes = parseTieNotes(process.argv.slice(2));

  const errors: string[] = [];
  const warnings: string[] = [];

  // ---- cross-file integrity (adverse P1 #4) ----
  const shortlist = ShortlistFile.parse(read("data/analysis/shortlist.json"));
  const shortlistSet = new Set(shortlist.candidates.map((c) => c.login));
  const deepSet = new Set(deep.candidates.map((c) => c.login));
  if (deepSet.size !== deep.candidates.length) {
    errors.push("duplicate candidate login in deep-ratings.json");
  }
  for (const l of deepSet) {
    if (!shortlistSet.has(l)) errors.push(`deep-rated ${l} is not in the shortlist`);
  }
  for (const l of shortlistSet) {
    if (!deepSet.has(l)) errors.push(`shortlisted ${l} was never deep-rated`);
  }
  const allRatedPrs: number[] = [];
  for (const cand of deep.candidates) {
    const prSet = new Set(cand.ratings.map((r) => r.prNumber));
    if (prSet.size !== cand.ratings.length) {
      errors.push(`${cand.login}: duplicate rating for the same PR`);
    }
    const enriched = new Set(cand.contributions.map((c) => c.prNumber));
    for (const r of cand.ratings) {
      if (!enriched.has(r.prNumber)) {
        errors.push(`${cand.login}: rating PR#${r.prNumber} has no enrichment record`);
      }
      allRatedPrs.push(r.prNumber);
    }
  }
  if (new Set(allRatedPrs).size !== allRatedPrs.length) {
    errors.push("a PR is rated under more than one candidate");
  }

  // ---- recompute ranking; ranked.json must MATCH (adverse P1 #2) ----
  const recomputed = rankPortfolios(
    deep.candidates.map((c) => ({
      login: c.login,
      scores: c.ratings.map((r) => contributionScore(r)),
    }))
  );
  for (const rc of ranked.candidates) {
    const re = recomputed.find((x) => x.login === rc.login);
    if (!re) {
      errors.push(`ranked.json has ${rc.login} but recomputation does not`);
      continue;
    }
    if (re.rank !== rc.rank || Math.abs(re.portfolioScore - rc.portfolioScore) > 0.011) {
      errors.push(
        `ranked.json stale for ${rc.login}: file says rank ${rc.rank}/${rc.portfolioScore}, recomputed ${re.rank}/${re.portfolioScore} — re-run score.ts`
      );
    }
  }

  // ---- verifier report is a publication GATE (adverse P1 #3) ----
  if (!existsSync("data/analysis/verifier-report.json")) {
    errors.push("verifier-report.json missing — run the verifier before publishing");
  } else {
    const report = VerifierReport.parse(read("data/analysis/verifier-report.json"));
    const expectedVerdicts = deep.candidates.reduce((a, c) => a + c.ratings.length, 0) * 4;
    const verdictKeys = report.verdicts.map(
      (v) => `${v.login}|${v.prNumber}|${v.dimension}`
    );
    if (new Set(verdictKeys).size !== verdictKeys.length) {
      errors.push("verifier report contains duplicate verdicts");
    }
    if (verdictKeys.length !== expectedVerdicts) {
      errors.push(
        `verifier report has ${verdictKeys.length} verdicts, expected exactly ${expectedVerdicts}`
      );
    }
    const flags = [
      ...report.verdicts.filter((v) => !v.supported).map(
        (v) => ({ login: v.login, prNumber: v.prNumber, dimension: v.dimension })
      ),
    ];
    if (flags.length > 0) {
      const adjudications = existsSync("data/analysis/adjudications.json")
        ? Adjudications.parse(read("data/analysis/adjudications.json"))
        : [];
      for (const f of flags) {
        const adj = adjudications.find(
          (a) =>
            a.login === f.login &&
            a.prNumber === f.prNumber &&
            a.dimension === f.dimension
        );
        if (!adj) {
          errors.push(
            `verifier flag not adjudicated: ${f.login} PR#${f.prNumber} ${f.dimension} — add to data/analysis/adjudications.json`
          );
        }
      }
    }
    if (report.orderingFlags.length > 0) {
      const adjudications = existsSync("data/analysis/adjudications.json")
        ? Adjudications.parse(read("data/analysis/adjudications.json"))
        : [];
      const orderingAdj = adjudications.some((a) => a.dimension === "ordering");
      if (!orderingAdj) {
        errors.push(
          `${report.orderingFlags.length} ordering flag(s) not adjudicated — add a dimension:"ordering" entry to adjudications.json`
        );
      }
    }
  }

  // ---- corpus + fact checks over every rating ----
  // Evidence must resolve inside FETCHED DATA: the merged-PR corpus, or the rated
  // contribution's own fetched linkedIssues / crossReferencedPrs / negativeEvidence
  // records (Pass B enrichment). Anything else is treated as fabricated.
  const urlPr = (url: string): number | null => {
    const m = /^https:\/\/github\.com\/PostHog\/posthog\/pull\/(\d+)(?:[/#?].*)?$/.exec(url);
    return m ? Number(m[1]) : null;
  };
  const urlIssueOrPr = (url: string): number | null => {
    const m =
      /^https:\/\/github\.com\/PostHog\/posthog\/(?:pull|issues)\/(\d+)(?:[/#?].*)?$/.exec(url);
    return m ? Number(m[1]) : null;
  };
  // per (login, ratedPr) → set of extra citable numbers from that PR's enrichment
  const enrichedRaw = JSON.parse(readFileSync("data/analysis/enriched.json", "utf8")) as {
    login: string;
    contributions: {
      prNumber: number | string;
      linkedIssues?: { number?: number; url?: string }[];
      crossReferencedPrs?: { number?: number; url?: string }[];
      negativeEvidenceCandidates?: { url?: string }[];
    }[];
  }[];
  const extraCitable = new Map<string, Set<number>>();
  for (const cand of enrichedRaw) {
    for (const con of cand.contributions) {
      const key = `${cand.login}|${Number(con.prNumber)}`;
      const s = new Set<number>();
      for (const li of con.linkedIssues ?? []) {
        if (li.number !== undefined) s.add(Number(li.number));
        const n = li.url ? urlIssueOrPr(li.url) : null;
        if (n !== null) s.add(n);
      }
      for (const xr of con.crossReferencedPrs ?? []) {
        if (xr.number !== undefined) s.add(Number(xr.number));
      }
      for (const ne of con.negativeEvidenceCandidates ?? []) {
        const n = ne.url ? urlIssueOrPr(ne.url) : null;
        if (n !== null) s.add(n);
      }
      extraCitable.set(key, s);
    }
  }
  const citable = (login: string, ratedPr: number, url: string): boolean => {
    const pullN = urlPr(url);
    if (pullN !== null && corpus.has(pullN)) return true;
    const anyN = urlIssueOrPr(url);
    if (anyN === null) return false;
    return extraCitable.get(`${login}|${ratedPr}`)?.has(anyN) ?? false;
  };
  /** Sliding-window quote match (adverse P1 #6): any normalized 12-char window
   *  of the justification appearing in fetched text counts as a quote. */
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  const quoteMatch = (justification: string, text: string): boolean => {
    const j = norm(justification);
    const t = norm(text);
    if (j.length < 12) return t.includes(j);
    for (let i = 0; i + 12 <= j.length; i += 4) {
      if (t.includes(j.slice(i, i + 12))) return true;
    }
    return false;
  };
  for (const cand of deep.candidates) {
    for (const rating of cand.ratings) {
      for (const dim of ["consequence", "reach", "leverage", "riskReductionQuality"] as const) {
        const d = rating[dim];
        if (!citable(cand.login, rating.prNumber, d.evidenceUrl)) {
          errors.push(
            `${cand.login} PR#${rating.prNumber} ${dim}: evidence does not resolve in fetched data; got ${d.evidenceUrl}`
          );
        }
        const cited = urlPr(d.evidenceUrl);
        if (d.basis === "fact") {
          const text = cited !== null ? corpusText.get(cited) : undefined;
          if (text === undefined || !quoteMatch(d.justification, text)) {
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
    // negativeEvidence citations obey the same corpus rule
    for (const enr of cand.contributions) {
      for (const ne of enr.negativeEvidence) {
        if (!citable(cand.login, enr.prNumber, ne.url)) {
          errors.push(
            `${cand.login} PR#${enr.prNumber}: negativeEvidence ${ne.url} does not resolve in fetched data`
          );
        }
      }
    }
  }

  // ---- GATE: all integrity errors must be clear BEFORE assembly ----
  // (assembly assumes consistent data; running it on inconsistent inputs
  //  crashes mid-way and masks the actual error report — rehearsal-caught bug)
  if (errors.length) {
    console.error(`PUBLISH BLOCKED — ${errors.length} error(s):`);
    for (const e of errors) console.error("  ✗ " + e);
    process.exit(1);
  }

  // ---- assemble top5 + nextConsidered from rank order ----
  const byRank = [...ranked.candidates].sort(
    (a, b) => a.rank - b.rank || a.login.localeCompare(b.login)
  );
  // A residual tie STRADDLING position 5 cannot be silently sliced (adverse P1 #5).
  if (byRank.length > 5 && byRank[4]!.rank === byRank[5]!.rank) {
    errors.push(
      `residual tie straddles the publish boundary (rank ${byRank[4]!.rank}: ${byRank[4]!.login} vs ${byRank[5]!.login}) — human must adjudicate the tie before publishing`
    );
  }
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
        const rawEnr = enrichedRaw
          .find((e) => e.login === cand.login)
          ?.contributions.find((c) => Number(c.prNumber) === r.prNumber) as
          | {
              changedFiles?: number | string;
              reviewThreadCount?: number | string;
              checkState?: string | null;
              crossReferencedPrs?: { number?: number; url?: string }[];
              linkedIssues?: { number?: number; title?: string; url?: string }[];
            }
          | undefined;
        return {
          prNumber: r.prNumber,
          title: enr.title,
          url: enr.url,
          mergedAt: enr.mergedAt,
          contributionScore: score,
          deepRating: r,
          iterationIntensity: enr.iterationIntensity,
          negativeEvidence: enr.negativeEvidence,
          ...(rawEnr
            ? {
                evidenceRefs: {
                  changedFiles: Number(rawEnr.changedFiles ?? 0),
                  reviewThreads: Number(rawEnr.reviewThreadCount ?? 0),
                  checkState: rawEnr.checkState ?? null,
                  // Only count cross-references that are themselves merged PRs
                  // inside the analyzed window, so the UI's claim is checkable.
                  crossReferencedPrs: (rawEnr.crossReferencedPrs ?? []).filter(
                    (x) => x.number !== undefined && corpus.has(Number(x.number))
                  ).length,
                  linkedIssues: (rawEnr.linkedIssues ?? [])
                    .filter((li) => li.number !== undefined && li.url !== undefined)
                    .map((li) => ({
                      number: Number(li.number),
                      title: String(li.title ?? ""),
                      url: String(li.url),
                    })),
                },
              }
            : {}),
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
    const survivalFile = existsSync("data/analysis/survival.json")
      ? (JSON.parse(readFileSync("data/analysis/survival.json", "utf8")) as {
          contributors: { login: string; survivingLines: number; windowAdditions: number; aggregateSurvival: number | null }[];
        })
      : null;
    const surv = survivalFile?.contributors.find((s) => s.login === rc.login);
    return {
      login: rc.login,
      association: cand.association,
      rank: rc.rank,
      ...(surv
        ? {
            unscoredSignals: {
              codeSurvivalRatio: surv.aggregateSurvival,
              survivingLines: surv.survivingLines,
              windowAdditions: surv.windowAdditions,
            },
          }
        : {}),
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
    usedFallbackShortlist: shortlist.fallback,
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
      : existsSync("data/published/impact.snapshot.json")
        ? (JSON.parse(
            readFileSync("data/published/impact.snapshot.json", "utf8")
          ) as { signalsNotScored: { signal: string; wouldMeasure: string; whyExcluded: string }[] })
            .signalsNotScored
        : [],
    methodologyNote:
      "GitHub-observable impact, not total performance. Every merged PR in the frozen 90-day window was individually triaged against anchored examples; the top candidates were deep-rated on cited evidence by a single judge; 5 published. Association is not employment.",
    ...(existsSync("data/analysis/pulse.json")
      ? { pulse: JSON.parse(readFileSync("data/analysis/pulse.json", "utf8")) as unknown }
      : {}),
    ...(existsSync("data/analysis/churn-graph-published.json")
      ? {
          churnGraph: JSON.parse(
            readFileSync("data/analysis/churn-graph-published.json", "utf8")
          ) as unknown,
        }
      : {}),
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
    let attempts = 0;
    for (;;) {
      attempts++;
      try {
        execFileSync("gh", ["api", path, "--jq", ".number"], { stdio: "pipe" });
        break;
      } catch (e: unknown) {
        const msg = String(e);
        if (msg.includes("404") || msg.includes("410")) {
          console.error(`PUBLISH BLOCKED — dead evidence URL: ${url}`);
          process.exit(1);
        }
        // 403/429 rate-limit: retry-after once, then warn (plan §6 semantics)
        if ((msg.includes("403") || msg.includes("429")) && attempts < 2) {
          execFileSync("sleep", ["3"]);
          continue;
        }
        warnings.push(`URL check inconclusive (rate-limit/transient) for ${url}`);
        break;
      }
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
