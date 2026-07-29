/**
 * D1 — deterministic catalog fetch + reconciliation for PostHog/posthog.
 *
 * Code decides everything here: window freeze, pagination, dedup, reconciliation,
 * bot exclusion, normalization. No LLM judgment anywhere in this file.
 *
 * Flow (02-plan.md §4.1):
 *   1. Freeze window [now-90d, now) as ISO constants at run start.
 *   2. GraphQL walk of merged PRs ordered UPDATED_AT DESC until updatedAt < cutoff.
 *   3. Dedupe by node ID; filter to mergedAt inside the window.
 *   4. Reconcile pre-exclusion unique count vs GitHub Search issueCount for the
 *      identical frozen ISO window (Search counts bots — so must we, here).
 *   5. Only then: exclude Bot-type authors (+ named blocklist), tally ghosts,
 *      normalize to NormalizedPR, write data/normalized/.
 */
import { execFile } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { promisify } from "node:util";
import { z } from "zod";
import { NormalizedPR } from "../web/src/lib/schemas.js";

const execFileP = promisify(execFile);

// ---------- frozen window ----------
// Persist the window on first run so a diagnostic re-run reconciles against the
// SAME frozen interval instead of silently sliding it.
const WINDOW_FILE = "data/raw/window.json";
const WindowShape = z.object({ cutoff: z.string(), runStartedAt: z.string() });

function isoSeconds(d: Date): string {
  return d.toISOString().replace(/\.\d{3}Z$/, "Z");
}

function freezeWindow(): { cutoff: string; runStartedAt: string } {
  if (existsSync(WINDOW_FILE)) {
    const w = WindowShape.parse(JSON.parse(readFileSync(WINDOW_FILE, "utf8")));
    console.error(`[fetch] reusing frozen window ${w.cutoff} .. ${w.runStartedAt}`);
    return w;
  }
  const runStartedAt = new Date();
  const cutoff = new Date(runStartedAt.getTime() - 90 * 24 * 60 * 60 * 1000);
  const w = { cutoff: isoSeconds(cutoff), runStartedAt: isoSeconds(runStartedAt) };
  mkdirSync("data/raw", { recursive: true });
  writeFileSync(WINDOW_FILE, JSON.stringify(w, null, 2));
  console.error(`[fetch] froze window ${w.cutoff} .. ${w.runStartedAt}`);
  return w;
}

// ---------- gh graphql plumbing ----------

async function ghGraphql(
  query: string,
  vars: Record<string, string>
): Promise<unknown> {
  const args = ["api", "graphql", "-f", `query=${query}`];
  for (const [k, v] of Object.entries(vars)) args.push("-f", `${k}=${v}`);
  let lastErr: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const { stdout } = await execFileP("gh", args, {
        maxBuffer: 100 * 1024 * 1024,
      });
      return JSON.parse(stdout);
    } catch (err) {
      lastErr = err;
      console.error(`[fetch] gh graphql attempt ${attempt} failed; retrying`);
      await new Promise((r) => setTimeout(r, attempt * 3000));
    }
  }
  throw lastErr;
}

// ---------- raw node shape (what we trust from the API, validated) ----------

const RawPrNode = z.object({
  number: z.number().int().positive(),
  id: z.string().min(1),
  url: z.string().url(),
  title: z.string(),
  body: z.string(),
  author: z
    .object({ login: z.string(), __typename: z.string() })
    .nullable(),
  authorAssociation: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  mergedAt: z.string().nullable(),
  labels: z.object({
    pageInfo: z.object({ hasNextPage: z.boolean() }),
    nodes: z.array(z.object({ name: z.string() })),
  }),
  additions: z.number().int().nonnegative(),
  deletions: z.number().int().nonnegative(),
  changedFiles: z.number().int().nonnegative(),
  reviews: z.object({ totalCount: z.number().int().nonnegative() }),
  closingIssuesReferences: z.object({
    totalCount: z.number().int().nonnegative(),
  }),
});
type RawPrNode = z.infer<typeof RawPrNode>;

const PageShape = z.object({
  data: z.object({
    repository: z.object({
      pullRequests: z.object({
        pageInfo: z.object({
          hasNextPage: z.boolean(),
          endCursor: z.string().nullable(),
        }),
        nodes: z.array(z.unknown()),
      }),
    }),
  }),
});

const CATALOG_QUERY = `
query($cursor: String) {
  repository(owner: "PostHog", name: "posthog") {
    pullRequests(first: 100, states: MERGED, orderBy: {field: UPDATED_AT, direction: DESC}, after: $cursor) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number
        id
        url
        title
        body
        author { login __typename }
        authorAssociation
        createdAt
        updatedAt
        mergedAt
        labels(first: 100) { pageInfo { hasNextPage } nodes { name } }
        additions
        deletions
        changedFiles
        reviews(first: 1) { totalCount }
        closingIssuesReferences(first: 1) { totalCount }
      }
    }
  }
}`;

// ---------- bot policy (02-plan.md §2.4) ----------
// Actor typename Bot, plus a SMALL named blocklist of user-account automation.
// Every exclusion is tallied with its reason; nothing is silently dropped.
const NAMED_BOT_BLOCKLIST = new Set(["posthog-bot"]);

function botReason(author: { login: string; __typename: string }): string | null {
  if (author.__typename === "Bot") return "GitHub actor type Bot";
  if (NAMED_BOT_BLOCKLIST.has(author.login.toLowerCase()))
    return "named bot blocklist (user-account automation)";
  return null;
}

// ---------- main ----------

async function main(): Promise<void> {
  const window = freezeWindow();
  const cutoffMs = Date.parse(window.cutoff);
  const runStartMs = Date.parse(window.runStartedAt);

  // 1) catalog walk
  const byNodeId = new Map<string, RawPrNode>();
  let cursor: string | null = null;
  let pages = 0;
  for (;;) {
    const vars: Record<string, string> = cursor ? { cursor } : {};
    const raw = await ghGraphql(CATALOG_QUERY, vars);
    const page = PageShape.parse(raw);
    const conn = page.data.repository.pullRequests;
    pages++;
    let minUpdated = Infinity;
    for (const n of conn.nodes) {
      const node = RawPrNode.parse(n);
      if (node.labels.pageInfo.hasNextPage) {
        throw new Error(
          `PR #${node.number}: labels connection truncated (hasNextPage=true) — hard fail per §4.1`
        );
      }
      const updatedMs = Date.parse(node.updatedAt);
      if (updatedMs < minUpdated) minUpdated = updatedMs;
      if (node.mergedAt === null) continue; // MERGED state should preclude this
      const mergedMs = Date.parse(node.mergedAt);
      if (mergedMs >= cutoffMs && mergedMs < runStartMs) {
        byNodeId.set(node.id, node); // dedupe by node ID
      }
    }
    console.error(
      `[fetch] page ${pages}: catalog=${byNodeId.size} minUpdated=${new Date(minUpdated).toISOString()}`
    );
    if (!conn.pageInfo.hasNextPage) break;
    if (minUpdated < cutoffMs) break; // UPDATED_AT DESC: nothing older can be in-window
    cursor = conn.pageInfo.endCursor;
    if (cursor === null) throw new Error("hasNextPage=true but endCursor=null");
  }

  const catalog = [...byNodeId.values()];
  const preExclusionLocal = catalog.length;
  // Corruption guard: node-ID dedup must also yield unique PR numbers —
  // a duplicate number with distinct node IDs means the walk raced badly.
  if (new Set(catalog.map((p) => p.number)).size !== preExclusionLocal) {
    throw new Error("duplicate PR numbers across distinct node IDs — corrupt catalog");
  }

  // 2) reconcile BEFORE any exclusion (Search counts bots; so does this count)
  const searchQuery = `repo:PostHog/posthog is:pr is:merged merged:${window.cutoff}..${window.runStartedAt}`;
  const searchRaw = await ghGraphql(
    `query($q: String!) { search(query: $q, type: ISSUE) { issueCount } }`,
    { q: searchQuery }
  );
  const searchCount = z
    .object({ data: z.object({ search: z.object({ issueCount: z.number() }) }) })
    .parse(searchRaw).data.search.issueCount;

  // GraphQL issueCount carries no incompleteness signal — cross-check via REST
  // search, which exposes incomplete_results. An incomplete count cannot reconcile.
  const { stdout: restOut } = await execFileP("gh", [
    "api",
    `search/issues?q=${encodeURIComponent(searchQuery)}&per_page=1`,
    "--jq",
    "{total_count, incomplete_results}",
  ]);
  const rest = z
    .object({ total_count: z.number(), incomplete_results: z.boolean() })
    .parse(JSON.parse(restOut));
  const reconciliationCheckedAt = isoSeconds(new Date());
  if (rest.incomplete_results) {
    console.error("[fetch] REST search reports incomplete_results=true — count untrustworthy");
    process.exit(2);
  }

  mkdirSync("data/raw", { recursive: true });
  mkdirSync("data/normalized", { recursive: true });
  writeFileSync("data/raw/catalog.json", JSON.stringify(catalog));

  const reconciled = preExclusionLocal === searchCount && searchCount === rest.total_count;
  console.error(
    `[fetch] reconciliation: pre-exclusion local ${preExclusionLocal} vs search ${searchCount} — ${reconciled ? "MATCH" : "MISMATCH"}`
  );

  // 3) exclusions AFTER reconciliation
  const exclusionTally = new Map<string, { reason: string; prCount: number }>();
  const ghosts: number[] = [];
  const humans: RawPrNode[] = [];
  for (const pr of catalog) {
    if (pr.author === null) {
      ghosts.push(pr.number);
      continue;
    }
    const reason = botReason(pr.author);
    if (reason !== null) {
      const cur = exclusionTally.get(pr.author.login) ?? { reason, prCount: 0 };
      cur.prCount++;
      exclusionTally.set(pr.author.login, cur);
      continue;
    }
    humans.push(pr);
  }

  // 4) normalize + schema-validate every retained PR
  const normalized = humans.map((pr) =>
    NormalizedPR.parse({
      number: pr.number,
      nodeId: pr.id,
      url: pr.url,
      title: pr.title,
      body: pr.body,
      author: pr.author && {
        login: pr.author.login,
        type: pr.author.__typename,
        association: pr.authorAssociation,
      },
      createdAt: pr.createdAt,
      updatedAt: pr.updatedAt,
      mergedAt: pr.mergedAt,
      labels: pr.labels.nodes.map((l) => l.name),
      additions: pr.additions,
      deletions: pr.deletions,
      changedFiles: pr.changedFiles,
      reviewCount: pr.reviews.totalCount,
      closingIssuesCount: pr.closingIssuesReferences.totalCount,
    })
  );

  const exclusions = [...exclusionTally.entries()].map(([login, e]) => ({
    login,
    reason: e.reason,
    prCount: e.prCount,
  }));
  const botPrsExcluded = exclusions.reduce((a, e) => a + e.prCount, 0);

  const meta = {
    repo: "PostHog/posthog",
    window,
    fetchedAt: isoSeconds(new Date()),
    pagesFetched: pages,
    reconciliationQuery: searchQuery,
    counts: {
      preExclusionLocal,
      searchCount,
      analyzed: normalized.length,
      botPrsExcluded,
      ghostPrs: ghosts.length,
    },
    restCrossCheck: {
      totalCount: rest.total_count,
      incompleteResults: rest.incomplete_results,
      reconciliationCheckedAt,
    },
    reconciled,
  };

  writeFileSync("data/normalized/prs.json", JSON.stringify(normalized));
  writeFileSync(
    "data/normalized/ghosts.json",
    JSON.stringify({ count: ghosts.length, prNumbers: ghosts }, null, 2)
  );
  writeFileSync(
    "data/normalized/exclusions.json",
    JSON.stringify(exclusions, null, 2)
  );
  writeFileSync("data/normalized/meta.json", JSON.stringify(meta, null, 2));

  console.error(
    `[fetch] wrote ${normalized.length} normalized PRs; bots excluded ${botPrsExcluded} across ${exclusions.length} accounts; ghosts ${ghosts.length}`
  );
  if (!reconciled) {
    console.error(
      `[fetch] RECONCILIATION FAILED: local ${preExclusionLocal} != search ${searchCount}. Query: ${searchQuery}`
    );
    process.exit(2);
  }
  console.log(
    `RECONCILED: pre-exclusion local ${preExclusionLocal} vs search ${searchCount} (query recorded), bots excluded ${botPrsExcluded}, ghosts ${ghosts.length}`
  );
}

main().catch((err) => {
  console.error("[fetch] fatal:", err);
  process.exit(1);
});
