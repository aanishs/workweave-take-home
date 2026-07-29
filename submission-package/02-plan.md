# WorkWeave PostHog Impact Dashboard — Execution Plan

**Status:** Final execution plan (v3 — revised after an untimed design-review session and a two-system adversarial red-team: a 14-agent attack/refutation workflow + an independent Codex review)
**Date:** July 28, 2026
**Constraint:** 90-minute timed build, one laptop-screen dashboard, all merged-PR data from a frozen 90-day window
**Timer disclosure:** The reported time covers the timed build only. Planning — deciding what impact should mean, what to cut, and where the analysis can go wrong — happened before the timer. This document is that planning output and is submitted as part of the package.

## 1. Executive decision

The deliverable is:

> A static, evidence-cited PostHog impact brief: every conclusion links to its GitHub evidence, distinguishes fact from inference, and decomposes into ratings a busy engineering leader can check in seconds.

Two deliberately separate surfaces:

1. **A local analysis pipeline** (scripts + agent skills on my machine) that ingests GitHub data, runs LLM judgment passes, verifies citations, and produces one versioned snapshot.
2. **A hosted, read-only dashboard** containing only static assets and that snapshot — no credentials, no mutation endpoint, no agent runtime. Read-only is guaranteed by architecture, not by hiding an edit button.

An earlier draft of this plan included a bespoke multi-agent harness (task-packet contracts, run manifests, JSONL trace archival, a four-lane parallel org). That was cut: the assignment grades the analysis and the dashboard, and the required agent-session export already demonstrates the agentic build honestly. The agentic-workflow story lives in the submission text and the session exports, not in built infrastructure.

## 2. Impact methodology

The result is called **GitHub-observable impact** — never total engineer impact or a performance score. Research supports the multidimensional stance: SPACE warns against reducing productivity to a single activity metric; DORA treats delivery performance as a team/system measure. ([SPACE](https://queue.acm.org/detail.cfm?id=3454124), [DORA](https://dora.dev/guides/how-to-empower-software-delivery-teams/))

Core vocabulary (canonical definitions in `CONTEXT.md`):

- **Contribution** — one merged PR plus its linked evidence (issues, reviews, follow-ups). The atomic unit of analysis.
- **Portfolio** — a contributor's top-k contributions combined with diminishing weights. The basis of rank — never a sum over all activity.
- **Window** — the frozen interval `[cutoff, run_started_at)`, cutoff exactly 90 days before run start.

### 2.1 The funnel

```text
Ingest ALL merged PRs in the window (~2,000 expected)
  → LLM-triage ALL of them (significance 0–5 against anchored examples + one-line reason;
    batched ~25/call, ~8 parallel workers, 4–6 fixed anchor PRs embedded in every prompt)
  → provisional portfolio score per contributor (top-3 triaged PRs, diminishing weights)
  → shortlist: top 10 contributors — deterministic tiebreak (count of 5s, then 4s, then 3s),
    and EVERYONE still tied with rank 10 is included, even if that makes 13 candidates
  → deep-rate the top 4 contributions of each (~40 deep ratings, ONE judge for all candidates)
  → rank by deep-rated portfolio score
  → publish top 5
```

Why these numbers: deep-rating 10 candidates to publish 5 means positions 6–10 were judged by the same deep process and lost — that is the answer to "why isn't person X in the top 5?" Deep-rating 4 PRs but ranking on the best 3 gives the deep pass one slot of slack to demote a triage darling.

Why 0–5 and the tiebreak (red-team finding, adversarially confirmed): a 0–3 triage scale under 1/0.5/0.25 weights produces only 17 possible provisional scores, so with dozens of prolific contributors a tie *spanning the top-10 cutoff* is near-certain, and shortlist membership would be decided by incidental sort order. The finer scale + deterministic tiebreak + include-all-boundary-ties makes the cutoff explainable.

Human check at shortlist time: alongside the shortlist, triage prints the 5 highest-significance PRs belonging to contributors who did **not** make the shortlist, each with its triage reason — so the 60-second human sanity check has actual near-misses to adjudicate, not just a list of names to nod at.

**Pre-declared fallback:** if the full triage pass stalls, degrade to a deterministic shortlist (linked issues, review depth, files touched, labels) and say so in the methodology panel. Honest degradation over silent degradation.

### 2.2 Ranking — the exact arithmetic, published

Two formulas, both in `rubric.json`, both displayed in the UI:

**Contribution score** = weighted mean of the four dimension ratings (each 0–3; dimension weights sum to 1; two decimals, no rounding games; a missing rating is a schema violation, not a zero). Range 0–3.

**Portfolio score = best contribution + 0.5 × second + 0.25 × third.** Range 0–5.25. Final-rank ties break by best contribution, then second, then third; a residual exact tie is shown *as* a tie and the human lead adjudicates on the record.

Each ranked contributor's evidence panel shows the computed line — e.g. `Portfolio 2.31 = 2.6 (PR #12345) + 0.5×2.1 + 0.25×1.9` — so the rank-driving arithmetic is visible per person, not buried in the methodology drawer. This is the direct answer to the assignment's "Score: 207 with no context" red flag.

A large number of small PRs can never mechanically beat a few consequential changes — this is the deliberate anti-volume design. Lines, commits, additions, deletions, PR count, and review count may appear as context; none directly increases rank. The scores are rubric judgments made comparable, not measurements — the UI presents them with their justifications attached, never as bare numbers.

### 2.3 Deep-rating dimensions

Each shortlisted contribution is rated 0–3 on four dimensions, **by one judge rating all candidates in a single pass** — per-candidate judges would make the ranking a comparison between uncalibrated raters (a generous agent's candidate beats a strict agent's candidate). Every rating requires a one-line justification and an evidence URL; a rating without both is rejected at the schema gate. Each dimension carries concrete 0/1/2/3 anchor examples in the prompt.

- **Consequence** — what capability, user outcome, reliability gain, or risk reduction plausibly resulted? Consequence claims are labeled **inferred** unless linked evidence documents an observed outcome — PR text proves intent and scope, not adoption.
- **Reach** — local component, subsystem, product area, or shared platform?
- **Leverage** — one-off delivery, or reusable foundation that enables future work?
- **Risk reduction & execution quality** (renamed from "quality/risk," which was directionally ambiguous) — did the work prevent defects, improve reliability, simplify a volatile area — or attract explicit negative evidence?

**Confidence** qualifies the whole rating (how strongly the records support the claims); it is not itself a scored dimension. Every conclusion is represented as `claim + fact/inference/unknown + confidence + source URLs`. The **fact** label is mechanically constrained: a claim may carry it only if its citation passes the corpus check (§6) *and* its justification quotes text present in the fetched evidence — everything else is auto-downgraded to inference by `publish.ts`. Honesty by code, not by vibes.

Optional per-contribution **counterfactual** ("without this work, PostHog would likely…"): emitted only at high confidence, rendered with an explicit `inference` tag, human-audited before publish, and the first thing dropped under time pressure. Below-high-confidence counterfactuals are *stripped by code*, not schema-rejected — normalization is deterministic work and retry loops at the worst moment are not.

### 2.4 Who is eligible

- **Bots excluded** — accounts of GitHub type `Bot` plus a small named blocklist; every excluded login and its reason published ("N PRs by M bots excluded"). Automation running under ordinary user accounts stays included unless manually verified — unexplained exclusions are worse than a visible bot.
- **All human authors included** regardless of `authorAssociation`, which is association, not proof of employment. Ranked contributors are badged with their association; "at PostHog" is interpreted as "in the PostHog repo." A community contributor landing top-5 is a finding, not a bug.
- **Deleted/ghost authors**: author is nullable; null-author PRs count in the catalog and reconciliation, are excluded from portfolios, and are tallied in provenance ("K PRs by deleted accounts").
- **AI-authorship attribution is out of scope** — not observable in public data; PRs are attributed to their GitHub author.

### 2.5 Stewardship, negative evidence, churn, labels

- **Review stewardship is not a rank input.** A pure reviewer cannot enter an authorship funnel, so giving authors stewardship credit inside the formula would be incoherent. Instead: one deterministic context stat per shortlisted candidate, pinned to the query `repo:PostHog/posthog is:pr is:merged merged:CUTOFF..RUN_START reviewed-by:LOGIN -author:LOGIN` and labeled precisely — "reviewed N of the window's merged PRs," explicitly context, not rank input — plus a named blind-spot entry (below).
- **Negative evidence** — explicitly attributed reverts ("Revert #12345", GitHub revert linkage) and follow-up fixes referencing the contribution lower risk-reduction & execution quality. Attribution must be explicit; absence of a revert proves nothing.
- **Iteration intensity** (the rework ratio, displayed under its honest name) — for shortlisted contributions only: sum of per-commit additions ÷ net PR additions, with a zero-denominator guard (net-zero PRs show "n/a"), computed in code. Shown as context and handed to the deep-rater as citable evidence, with an explicit prompt warning that high values are ambiguous (iteration vs. thrash). Never a formula term.
- **Labels as context, never weights.** Verified against the live repo: PostHog's label taxonomy is routing + process (`feature/*`, CI-control, releases); merged PRs mostly carry bot/process labels (`stamphog`, `skip-agent-review`), while impact-ish labels (`P0`–`P3++`, `bug`, `security`) live on issues. So labels on PRs and linked issues are ingested and cited by the deep-rater ("closes a P0," "security-labeled") — feeding judgment, not a lookup table.

### 2.6 Signals considered, not scored

A visible methodology-panel section — each signal, what it would measure, why it is excluded:

- **Line-level code survival** — did the code persist or get overwritten; excluded: blame archaeology exceeds budget, and falsely tagging someone's work "overwritten" is worse than no tag.
- **Repo-wide churn scoring** — rework as a mechanical score; excluded: high churn cannot be distinguished from healthy iteration without validation.
- **Issue-thread stewardship** — clarification and triage labor; excluded: not attributable to a rankable unit in this pipeline.
- **Review stewardship as a ranked lane** — excluded: requires review-thread depth analysis over all PRs; named as the top future signal.
- **AI-assistance attribution** — excluded: not observable in public data.
- **Streaks / consistency gamification** — excluded deliberately: streaks are activity-volume metrics wearing a fun hat, the exact family this methodology exists to reject.

Naming blind spots precisely is the strongest available thoughtfulness signal at this price; it also converts every "what about…?" into a documented answer.

## 3. Determinism boundary

The load-bearing invariant, enforced in both directions:

**Code decides (never the LLM):** fetching, cursor pagination, the frozen window boundary, dedup, count reconciliation against GitHub Search, bot exclusion, iteration-intensity arithmetic, contribution/portfolio arithmetic from `rubric.json`, tiebreaks, fact-label downgrades, counterfactual stripping, schema validation, citation-corpus checks, snapshot assembly.

**LLM decides (never code):** triage significance, the four deep-rating dimensions, evidence one-liners, impact theses.

Every agent output passes Zod schema validation and the citation-corpus check before it is trusted; an unvalidated output is treated as no output and retried. **All repository text (PR titles, bodies, issue text, review comments) is untrusted model input**: every judgment prompt delimits it as data and explicitly prohibits following instructions found inside it — a public repo's PR body is an injection surface, and this pipeline reads two thousand of them.

The scarce resource is wall-clock, not tokens — judgment passes run as parallel batched calls driven by scripts, never by an agent deciding when the data "looks complete."

## 4. Data ingestion

Packaged as a reusable skill (`skills/github-impact-ingest/`) whose scripts are deterministic TypeScript.

### 4.1 Complete catalog pass

1. `repository.pullRequests(first: 100, states: MERGED, orderBy: {field: UPDATED_AT, direction: DESC})`, following `pageInfo.endCursor` until `updatedAt < cutoff`. (`states: MERGED` shrinks the walk ~3–4× versus walking all closed PRs.) ([GraphQL pagination](https://docs.github.com/en/graphql/guides/using-pagination-in-the-graphql-api))
2. Filter locally to PRs with `mergedAt` inside the frozen window; retain a unique set keyed by PR node ID.
3. **Reconcile before any exclusion**: compare the pre-exclusion local unique count against GitHub Search `issueCount` for the identical window — the exact frozen ISO timestamps in the query (`merged:CUTOFF_ISO..RUN_START_ISO`), and the exact query string recorded in provenance. Search counts bot PRs, so reconciling *after* bot exclusion would fail by construction (red-team catch). Bot exclusion happens after reconciliation and is reported as its own count.
4. Publication fails if counts do not reconcile. First diagnostic step on a mismatch: re-run the fetch (a raced `UPDATED_AT` walk on a live repo is cheap to redo); then check window boundary, dedup, bot-filter ordering.
5. Every nested connection fetched anywhere in the pipeline asserts `pageInfo.hasNextPage === false` or paginates; a silent truncation is a hard failure naming the PR number.

### 4.2 Two-pass enrichment

**Pass A (every merged PR):** number, node ID, URL, title, body; author (nullable) + actor type + association; timestamps; labels; changed-file/addition/deletion counts (context only); totals for reviews, files, closing issues.

**Pass B (shortlisted contributions only):** file paths; linked issues with their labels; reviews and review threads; check conclusions; explicit revert/follow-up links; per-commit addition/deletion stats for iteration intensity — each with the `hasNextPage` assertion from §4.1. ([PullRequest schema](https://docs.github.com/en/graphql/reference/pulls))

### 4.3 Provenance (lightweight)

The snapshot records: repository, frozen window, fetch time, pages fetched, the exact Search reconciliation query and both counts (pre-exclusion local vs. Search), bot/ghost/exclusion tallies with reasons, and rubric version. (The earlier draft's checksum-manifest apparatus is cut; the session export is the audit trail.)

## 5. Dashboard specification

Design target: **no scrolling required to answer the question at 1280×700 and above** (the assignment says "laptop screen," not "my laptop's screen").

- **Header:** "GitHub-observable impact, not total performance" · exact window · N merged PRs analyzed, M bot PRs excluded · snapshot timestamp · methodology control.
- **Left rail:** the ranked top 5. Selecting a contributor swaps the evidence panel — the required interactivity, and enough.
- **Evidence panel (per contributor):** one-sentence impact thesis · the computed portfolio line (`Portfolio 2.31 = 2.6 + 0.5×2.1 + 0.25×1.9`) · top-3 contributions as an **accordion — one contribution's dimension detail expanded at a time** (three fully-expanded contributions × four justified dimensions cannot fit one screen with real text; red-team catch) · association badge · "reviewed N of the window's merged PRs" context stat · iteration intensity · any high-confidence counterfactual, tagged `inference`.
- **Methodology drawer:** the rubric with live weights and both formulas from `rubric.json` · the funnel ("~2,000 triaged → 10 deep-rated → 5 published") · a compact **"next five considered" table** (ranks 6–10 with scores and evidence links — the claim that the top 5 "won" is verifiable, not asserted) · eligibility and exclusions · "Signals considered, not scored."

Cut from scope: filters (filtering five people is UI theater), prompt chips / any chat surface (a fake chat is worse than no chat), per-contributor "what would change this conclusion" prose (the weight-slider stretch answers it mechanically), streaks and any fun-mode toggle (a second surface to QA under the buggy-UI red flag; and streaks are volume metrics).

The browser never fetches GitHub — the snapshot is bundled at build time. Predictable performance, no runtime API failures, and comfortably under the 10-second load red line.

## 6. Verification and publication gates

**One bounded verifier pass:** a single subagent, run once after scoring. Input: the 10 candidates' rated portfolios **plus the underlying evidence excerpts, with the original ratings withheld until it has formed its own per-claim view** — a verifier that only re-reads the judge's output is circular (red-team catch). Three checks: (1) per-claim support verdict — does the cited evidence actually support the one-liner; (2) fact vs. inference labels honest; (3) any indefensible top-5 ordering, flagged with a reason. Output: a pass/flag list, human-adjudicated. It does not re-rank, re-rate, or write prose.

**Five mechanical gates before publish:**

1. Count reconciliation passed (pre-exclusion local unique count = GitHub Search count for the identical ISO window; query recorded).
2. Snapshot validates against the Zod schema; **every cited PR/issue number resolves inside the fetched corpus** (a fabricated citation cannot pass by pointing at any real URL — github.com returns 200 for essentially everything); URL liveness sampled via authenticated `gh api` with 429/403-ratelimit = retry-after and only 404/410 = genuine failure.
3. All verifier flags adjudicated — none outstanding.
4. Web bundle clean: `grep -rE 'api\.github\.com|ghp_|gho_|github_pat_|sk-|VITE_.*(TOKEN|KEY)' web/dist` returns zero hits; devtools network tab shows same-origin requests only; `web/dist` under ~1.5 MB and `impact.snapshot.json` under ~300 KB (the 10-second red flag gets a number, not a feeling).
5. Incognito load of the production URL: renders the top 5, contributor selection swaps the panel, accordion expands, methodology drawer opens, evidence links click through to GitHub, no horizontal scroll after a resize to 1280×700, loads well under 10 seconds — a named checklist, not an impression.

## 7. Build substrate

**Stack:** Vite + React + TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`); Zod schemas as the single source of truth for the snapshot type; `tsx` for scripts. No Python, no untyped JS. Values crossing a process/file/API/agent boundary are `unknown` until parsed. **The canonical schemas live at `web/src/lib/schemas.ts`** — inside the web build root so Vercel can always resolve them — and the pipeline scripts import from there (tsx resolves across directories fine; Vercel's build root does not; red-team catch).

**Repo shape and write ownership:**

```text
CONTEXT.md          # domain glossary
rubric.json         # triage scale, dimension weights, both formulas, tiebreaks, funnel sizes
scripts/            # fetch.ts, triage.ts, deep-rate.ts, score.ts, verify.ts, publish.ts
skills/
  github-impact-ingest/SKILL.md
data/               # raw/ normalized/ analysis/ published/impact.snapshot.json
web/                # Vite app; src/lib/schemas.ts (canonical); public/data/impact.snapshot.json
```

The Lead explicitly owns `web/public/data/`, `vercel.json`, and all deploys — the earlier "Frontend owns `web/` exclusively" rule contradicted the Lead writing data and deploy config into it (red-team catch). Frontend owns `web/src/`.

**Tests (two, high-signal):** a table-driven scoring test proving both formulas, the tiebreaks, and that volume cannot win; a snapshot schema round-trip. The browser click-through is gate 5's named checklist, run manually — 90 minutes does not buy CI.

**Hosting:** Vercel, static output only, with `vercel.json` security headers (CSP, `X-Content-Type-Options`, `Referrer-Policy`, restrictive `Permissions-Policy`, `frame-ancestors 'none'`). **Fixture builds deploy to a preview URL only — the production URL only ever receives real, gate-passed data.** Deploying fixture data to production as a placeholder means a failed redeploy leaves plausible fabricated engineers on the submitted link — the worst possible failure (red-team catch). Deploy handoff: Frontend reports frozen → Lead records the commit SHA → that SHA builds and deploys, so the shipped artifact is never an indeterminate filesystem state.

**Agent-readable by design:** the published `impact.snapshot.json` at a stable URL, with its schema described in the methodology panel, is the machine-consumable data plane. An MCP server over it would be a thin read-only adapter — deferred (see §9), claimed honestly in the submission text.

### Why a static snapshot and not a database (considered: Convex)

A persistent backend (Convex was the concrete candidate — TS-native, reactive queries, strong React/CLI ergonomics) was considered and rejected for this build:

- The dashboard's data is **one immutable document, written once** — a database's value begins where data changes, and immutability here is a design claim being sold, not a limitation. With a backend, "read-only" degrades from *there is nothing to mutate* to *we didn't write a mutation*.
- A backend puts a **network dependency on first paint** — the "10 seconds to load" and "link doesn't load" red flags currently have zero failure modes because the data ships inside the static bundle.
- It would reintroduce **client config/keys** into a bundle whose security gate is "no secrets, no external requests," and adopt a **new framework at T+0** — the exact move the feature-freeze rule bans at T+60.
- The stretch CLI is *more* agent-friendly as-is: a public JSON URL and `fetch`, no client library.

**Where it is right — future direction:** everything this plan defers is database-shaped — adjudication records accumulating across runs, run-over-run rubric comparison, orchestrator steering, a live MCP surface. That is multi-writer, append-heavy, reactive work: Convex's actual sweet spot, and its TS-native schema story lines up with the Zod-everywhere stance here. The snapshot contract is designed so a persistent backend can subsume it for multi-run evaluation without touching the dashboard.

## 8. 90-minute execution timeline

Single orchestrator (me + normal agent workflow); subagents used where parallelism is free. No bespoke coordination machinery. Timeline pressure was red-teamed from both sides: an adversarial workflow refuted "the schedule is not credible" (the degradation ladder is real and pre-declared), but the free overlaps it and Codex identified are folded in below.

**Codex Adverse gate (every milestone, every tab):** after each milestone, the producing tab WIP-commits its lane and runs a scoped adversarial Codex review of the diff (4-minute timeout, medium effort; defined in CLAUDE.md). P1 findings are fixed before proceeding; P2s are logged and deferred per the freeze rules; a timeout is logged and skipped, never retried into the schedule. Accepted cost: ~2–4 min per milestone, budgeted into the phases below. Only the human may waive an individual pass.

| Minutes | Work |
|---|---|
| 0–10 | Start timer. Scaffold repo, `rubric.json`, schemas at `web/src/lib/schemas.ts`, frozen fixture snapshot. Kick off catalog fetch. Frontend starts one-screen layout against the fixture. **Data lane writes `triage.ts` while the fetch runs** — no idle wait. |
| 10–30 | Ingestion completes + reconciles (pre-exclusion). Triage fan-out over all PRs (parallel batches, anchored 0–5). Dashboard takes shape against fixture. |
| 30–45 | Shortlist forms (tiebreaks + near-miss print → 60-second human check). **Pass B starts on the provisional top-6 as soon as early triage stabilizes** — overlap, not sequence. **~Minute 40: fixture deploy to a PREVIEW URL** (screenshot it as backup) · **pre-write the submission description template with blanks during this lull.** |
| 45–60 | Single-judge deep rating (tripwire: **not done by T+52 → cut to 3 per candidate immediately**). Scoring, snapshot assembly, verifier pass, human adjudication of flags and counterfactuals. **Feature freeze at 60.** |
| 60–78 | Bind real snapshot, fix contract mismatches, freeze → SHA → **production** deploy, run gates 1–4, gate 5 checklist. |
| 78–90 | **Reserved exclusively for submission**: secret-scan the session exports, `/export` all tabs, screenshot, fill the pre-written description, verify every artifact is uploadable, stop timer. This block is protected — export/upload is real work, not an afterthought (red-team catch). |

**Feature-freeze rule (minute 60):** no new metrics, no new framework, no stretch items that aren't already working. Only completeness, correctness, evidence, accessibility, deployment, and load-time blockers may be fixed. If the audit gets squeezed, counterfactuals are dropped first, then the reviews-given stat. Never dropped: citations, methodology drawer, gates.

**Stretch items (only after gate 5 passes, in order):**

1. **Weight sliders** — the snapshot carries per-dimension ratings, so the dashboard can re-rank client-side: "disagree with our weights? Move them and watch the ranking change." Promoted above the CLI because it serves a stated evaluation criterion ("can we validate the findings?"), and Frontend builds the ratings table anyway, making sliders a ~15-line addition.
2. **`impact` CLI + `SKILL.md`** — one `tsx` file, three read-only commands (`top`, `contributor <login>`, `contribution <pr#>`) printing rated evidence with URLs, making "agents can consume this" demonstrable in the session export.
3. **Repo pulse strip** — a footer of deterministic, repo-level trivia from data already ingested: busiest merge hour, largest/smallest merged PR, median time-to-merge, longest-open PR that finally merged, top bot by excluded PRs (doubling as the exclusions disclosure). The repo is the character; the people are never gamified — no streaks, no per-person badges.

## 9. Scope boundaries

**In (timed):** deterministic, reconciled 90-day ingestion · full-coverage anchored LLM triage · single-judge deep-rated shortlist · published two-formula ranking with visible per-contributor arithmetic · evidence-cited static dashboard · corpus-checked citations + verifier pass + five gates · Vercel deployment with preview/production separation.

**Deferred, deliberately:** MCP server over the snapshot (thin adapter by design) · persistent backend for multi-run evaluation (Convex-shaped; see §7 for why the snapshot wins now) · review-stewardship ranking lane · line-level code survival analysis · orchestrator steering / closed-loop evaluation on the adjudication record · live chat or any public model endpoint · multi-provider harness · streaks or any person-level gamification. Each deferred item is either named in "Signals considered, not scored" or claimed as future work in the submission text — nothing is silently dropped.

## 10. Submission package

Five upload slots, used as: (1) this plan; (2–3) complete build-session exports, timer-start to timer-stop, **secret-scanned before upload** (`grep -E 'ghp_|gho_|github_pat_|sk-'` over the export files — they are going to a third party and are the one channel the web-bundle gate never sees; red-team catch), zipped if needed; (4) dashboard screenshot (insurance if the URL hiccups during grading); (5) spare. Plus the dashboard URL, the timer reading, and a short description.

Suggested description:

> I treated impact as an evidence-backed portfolio of consequential outcomes — consequence, reach, leverage, and risk reduction — not activity volume. Every merged PostHog PR from a frozen 90-day window was individually LLM-assessed against anchored examples; the top 10 contributors were deep-rated on cited evidence by a single calibrated judge, and 5 published. Rankings decompose into per-dimension ratings — each with a one-line justification and a direct GitHub link, and the exact arithmetic shown per contributor; a separate verifier independently checked every claim against the evidence, and the methodology panel names the signals I considered and chose not to score. The dashboard is an immutable read-only snapshot — also the machine-readable contract a future agent/MCP surface would consume. The plan was adversarially red-teamed by a 14-agent workflow and an independent Codex review before the build. Reported time covers the timed build; the attached plan is the untimed design work that preceded it.

## 11. Pre-timer preflight (today, before anything is timed)

- `gh auth status` and **the right rate-limit buckets for a GraphQL + Search pipeline**: `gh api rate_limit --jq '.resources | {core, graphql, search}'` — require `graphql.remaining > 4000` and `search.remaining > 25` (checking only REST "core" measures the wrong pipe; red-team catch).
- **Run one live representative triage batch** (25 real PRs through one worker) to verify concurrency, latency, and output validity before the plan bets on 8 parallel workers.
- Node/`tsx` availability, `vercel whoami` (CLI installed; login is interactive).
- An auth or throughput yak-shave inside the window is pure loss. Parallel work does not begin until `rubric.json`, the schemas, and the fixture exist (minute 0–10 deliverables).
