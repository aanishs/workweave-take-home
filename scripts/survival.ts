/**
 * Code survival / churn — Layer 1, fully deterministic (05-survival-plan.md).
 * Runs against a local clone (REPO_DIR env). PostHog squash-merges, so commit
 * subjects carry "(#12345)" — commit↔PR mapping needs no API calls.
 *
 * Modes:
 *   map    — window commit SHA ↔ PR number map           → data/analysis/survival-map.json
 *   blame  — repo-wide HEAD blame → per-PR surviving lines, survival ratios,
 *            per-contributor aggregates                   → data/analysis/survival.json
 *   graph  — who-overwrote-whom: for every window commit, blame the parent for
 *            removed lines; victim PR ∈ window → edge     → data/analysis/overwrite-graph.json
 *
 * All arithmetic; no LLM anywhere. Layer 2 (overwrite classification) is a
 * separate, later judgment pass. Never touches the published snapshot.
 */
import { execFile } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";
import { z } from "zod";
import { NormalizedPR } from "../web/src/lib/schemas.js";

const exec = promisify(execFile);
const REPO = process.env["REPO_DIR"] ?? "";
if (!REPO) {
  console.error("REPO_DIR env required (path to posthog clone)");
  process.exit(1);
}
const git = async (args: string[], maxBuffer = 64 * 1024 * 1024) =>
  (await exec("git", ["-C", REPO, ...args], { maxBuffer })).stdout;

/** Noise classes excluded from churn accounting (red-team rule). */
const NOISE = [
  /(^|\/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock|Cargo\.lock|poetry\.lock|uv\.lock)$/,
  /\.(snap|min\.js|min\.css|svg|png|jpg|gif|ico|woff2?|map)$/,
  /(^|\/)(__snapshots__|node_modules|dist|build)\//,
  /\.(ambr|har)$/,
  /(^|\/)(schema\.py|schema-general\.ts|query_schema|generated)/i,
];
const isNoise = (p: string) => NOISE.some((r) => r.test(p));

const loadWindowPrs = () =>
  z.array(NormalizedPR).parse(JSON.parse(readFileSync("data/normalized/prs.json", "utf8")));

const PR_RE = /\(#(\d+)\)\s*$/;

async function buildMap() {
  const cutoff = (JSON.parse(readFileSync("data/raw/window.json", "utf8")) as { cutoff: string })
    .cutoff;
  const out = await git(["log", `--since=${cutoff}`, "--first-parent", "--format=%H %s"]);
  const commitToPr: Record<string, number> = {};
  const prToCommit: Record<number, string> = {};
  for (const line of out.split("\n")) {
    const sp = line.indexOf(" ");
    if (sp < 0) continue;
    const sha = line.slice(0, sp);
    const m = PR_RE.exec(line.slice(sp + 1));
    if (m) {
      const pr = Number(m[1]);
      commitToPr[sha] = pr;
      prToCommit[pr] = sha;
    }
  }
  writeFileSync(
    "data/analysis/survival-map.json",
    JSON.stringify({ commitToPr, prToCommit }, null, 2)
  );
  console.log(`MAP: ${Object.keys(commitToPr).length} window commits mapped to PRs`);
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      for (;;) {
        const idx = i++;
        if (idx >= items.length) return;
        results[idx] = await fn(items[idx]!);
      }
    })
  );
  return results;
}

async function blame() {
  const { commitToPr } = JSON.parse(
    readFileSync("data/analysis/survival-map.json", "utf8")
  ) as { commitToPr: Record<string, number> };
  const prs = loadWindowPrs();
  const byNumber = new Map(prs.map((p) => [p.number, p]));
  const files = (await git(["ls-files"]))
    .split("\n")
    .filter((f) => f && !isNoise(f));
  console.log(`BLAME: ${files.length} files (noise excluded), 12 workers…`);

  const surviving = new Map<number, number>(); // pr -> surviving line count
  let done = 0;
  await pool(files, 12, async (f) => {
    try {
      // count lines per commit: porcelain emits one "<sha> <..>" header per line-group
      const out = await git(["blame", "--line-porcelain", "HEAD", "--", f]);
      for (const line of out.split("\n")) {
        // header lines: "<40-hex> <orig> <final> [<num>]"
        if (line.length > 41 && line[40] === " " && /^[0-9a-f]{40}$/.test(line.slice(0, 40))) {
          const pr = commitToPr[line.slice(0, 40)];
          if (pr !== undefined) surviving.set(pr, (surviving.get(pr) ?? 0) + 1);
        }
      }
    } catch {
      /* binary/renamed edge cases — skip file */
    }
    if (++done % 2000 === 0) console.log(`  …${done}/${files.length} files`);
  });

  const perPr = [...surviving.entries()]
    .map(([pr, lines]) => {
      const meta = byNumber.get(pr);
      return {
        prNumber: pr,
        survivingLines: lines,
        additions: meta?.additions ?? null,
        survivalRatio:
          meta && meta.additions > 0 ? Math.min(1, +(lines / meta.additions).toFixed(3)) : null,
        author: meta?.author?.login ?? null,
        title: meta?.title.slice(0, 90) ?? null,
        mergedAt: meta?.mergedAt ?? null,
      };
    })
    .sort((a, b) => b.survivingLines - a.survivingLines);

  const byAuthor = new Map<string, { surviving: number; additions: number; prs: number }>();
  for (const p of perPr) {
    if (!p.author || p.additions === null) continue;
    const a = byAuthor.get(p.author) ?? { surviving: 0, additions: 0, prs: 0 };
    a.surviving += p.survivingLines;
    a.additions += p.additions;
    a.prs += 1;
    byAuthor.set(p.author, a);
  }
  const contributors = [...byAuthor.entries()]
    .map(([login, a]) => ({
      login,
      prsWithSurvivingCode: a.prs,
      survivingLines: a.surviving,
      windowAdditions: a.additions,
      aggregateSurvival: a.additions > 0 ? +(a.surviving / a.additions).toFixed(3) : null,
    }))
    .sort((a, b) => b.survivingLines - a.survivingLines);

  writeFileSync(
    "data/analysis/survival.json",
    JSON.stringify({ generatedAt: new Date().toISOString(), perPr, contributors }, null, 2)
  );
  console.log(
    `SURVIVAL: ${perPr.length} window PRs have surviving code in HEAD; top contributor by surviving lines: ${contributors[0]?.login} (${contributors[0]?.survivingLines})`
  );
}

async function graph() {
  const { commitToPr } = JSON.parse(
    readFileSync("data/analysis/survival-map.json", "utf8")
  ) as { commitToPr: Record<string, number> };
  const prs = loadWindowPrs();
  const authorOf = new Map(prs.map((p) => [p.number, p.author?.login ?? "ghost"]));
  const commits = Object.keys(commitToPr);
  console.log(`GRAPH: scanning removals in ${commits.length} window commits, 8 workers…`);

  // edge key: killerPr|victimPr -> lines
  const edges = new Map<string, number>();
  let done = 0;
  await pool(commits, 8, async (sha) => {
    try {
      const diff = await git(["show", sha, "--format=", "--unified=0", "--first-parent"]);
      // collect removed ranges per file: @@ -start,count +.. @@ under --- a/<file>
      let file = "";
      const ranges: { file: string; start: number; count: number }[] = [];
      for (const line of diff.split("\n")) {
        if (line.startsWith("--- a/")) file = line.slice(6);
        else if (line.startsWith("--- /dev/null")) file = "";
        else if (line.startsWith("@@") && file && !isNoise(file)) {
          const m = /^@@ -(\d+)(?:,(\d+))? /.exec(line);
          if (m) {
            const count = m[2] === undefined ? 1 : Number(m[2]);
            if (count > 0) ranges.push({ file, start: Number(m[1]), count });
          }
        }
      }
      const killer = commitToPr[sha]!;
      // blame the PARENT for each removed range → victims
      const byFile = new Map<string, { start: number; count: number }[]>();
      for (const r of ranges) {
        const list = byFile.get(r.file) ?? [];
        list.push(r);
        byFile.set(r.file, list);
      }
      for (const [f, rs] of byFile) {
        const Largs = rs.flatMap((r) => ["-L", `${r.start},+${r.count}`]);
        try {
          const out = await git(["blame", "--line-porcelain", ...Largs, `${sha}^`, "--", f]);
          for (const line of out.split("\n")) {
            if (line.length > 41 && line[40] === " " && /^[0-9a-f]{40}$/.test(line.slice(0, 40))) {
              const victim = commitToPr[line.slice(0, 40)];
              if (victim !== undefined && victim !== killer) {
                const k = `${killer}|${victim}`;
                edges.set(k, (edges.get(k) ?? 0) + 1);
              }
            }
          }
        } catch {
          /* file renamed/binary at parent — skip */
        }
      }
    } catch {
      /* merge/edge commit — skip */
    }
    if (++done % 500 === 0) console.log(`  …${done}/${commits.length} commits`);
  });

  const edgeList = [...edges.entries()]
    .map(([k, lines]) => {
      const [killer, victim] = k.split("|").map(Number) as [number, number];
      return {
        killerPr: killer,
        killerAuthor: authorOf.get(killer) ?? "out-of-corpus",
        victimPr: victim,
        victimAuthor: authorOf.get(victim) ?? "out-of-corpus",
        linesOverwritten: lines,
      };
    })
    .sort((a, b) => b.linesOverwritten - a.linesOverwritten);

  // author->author aggregate (self-overwrites tracked separately — iteration, not conflict)
  const pairAgg = new Map<string, number>();
  let selfLines = 0;
  for (const e of edgeList) {
    if (e.killerAuthor === e.victimAuthor) {
      selfLines += e.linesOverwritten;
      continue;
    }
    const k = `${e.killerAuthor}→${e.victimAuthor}`;
    pairAgg.set(k, (pairAgg.get(k) ?? 0) + e.linesOverwritten);
  }
  const authorPairs = [...pairAgg.entries()]
    .map(([k, lines]) => ({ pair: k, linesOverwritten: lines }))
    .sort((a, b) => b.linesOverwritten - a.linesOverwritten);

  writeFileSync(
    "data/analysis/overwrite-graph.json",
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        prEdges: edgeList,
        authorPairs,
        selfOverwriteLines: selfLines,
        note: "Deterministic Layer 1 only. Interpretation (iteration vs direction-change vs defect) requires the Layer-2 classification pass — raw overwrite counts MUST NOT be read as negative signal.",
      },
      null,
      2
    )
  );
  console.log(
    `GRAPH: ${edgeList.length} PR→PR edges; self-overwrite (iteration) lines: ${selfLines}; top cross-author pair: ${authorPairs[0]?.pair} (${authorPairs[0]?.linesOverwritten})`
  );
}

const mode = process.argv[2];
if (mode === "map") await buildMap();
else if (mode === "blame") await blame();
else if (mode === "graph") await graph();
else {
  console.error("usage: REPO_DIR=<clone> survival.ts map|blame|graph");
  process.exit(1);
}
