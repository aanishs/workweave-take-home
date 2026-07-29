/**
 * Transforms the raw overwrite graph (data/analysis/overwrite-graph.json) into
 * the published churnGraph shape (capped, neutral names, disclaimer) and writes
 * data/analysis/churn-graph-published.json. publish.ts embeds it when present.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";

const Raw = z.object({
  prEdges: z.array(
    z.object({
      killerPr: z.number().int(),
      killerAuthor: z.string(),
      victimPr: z.number().int(),
      victimAuthor: z.string(),
      linesOverwritten: z.number().int().positive(),
    })
  ),
  authorPairs: z.array(z.object({ pair: z.string(), linesOverwritten: z.number().int().positive() })),
  selfOverwriteLines: z.number().int().nonnegative(),
});

const raw = Raw.parse(JSON.parse(readFileSync("data/analysis/overwrite-graph.json", "utf8")));

// Published edges: human-attributable only. "out-of-corpus" endpoints are
// bot/excluded PRs (mostly automated regeneration thrash) — kept in the raw
// local graph, dropped from the people-focused published view.
const human = raw.prEdges.filter(
  (e) => e.killerAuthor !== "out-of-corpus" && e.victimAuthor !== "out-of-corpus"
);
const published = {
  disclaimer:
    "Deterministic git-blame attribution only. Superseded code is usually healthy iteration or a planned direction change — this graph is uninterpreted and does not affect any ranking. Bot/automation edges are excluded from this view.",
  topEdges: human.slice(0, 100).map((e) => ({
    byPr: e.killerPr,
    byAuthor: e.killerAuthor,
    ofPr: e.victimPr,
    ofAuthor: e.victimAuthor,
    lines: e.linesOverwritten,
  })),
  authorPairs: raw.authorPairs.filter((p) => !p.pair.includes("out-of-corpus")).slice(0, 100).map((p) => ({ pair: p.pair, lines: p.linesOverwritten })),
  selfIterationLines: raw.selfOverwriteLines,
  totalEdges: human.length,
};

writeFileSync("data/analysis/churn-graph-published.json", JSON.stringify(published, null, 2));
console.log(
  `CHURN PUBLISHED SHAPE: ${published.topEdges.length}/${published.totalEdges} edges, ${published.authorPairs.length} author pairs, selfIteration=${published.selfIterationLines}`
);
