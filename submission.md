# Submission — WorkWeave PostHog Impact Dashboard

## Dashboard URL

**PRODUCTION URL:** `___________________` ← final production alias after L5 real-data deploy

## Timer

- Timer started: `17:50` (local)
- Timer stopped: `_____`
- **Reported build time: `_____`** (reported straight — no subtractions)
- Disclosure line (include verbatim): *Reported time covers the timed build. Before starting the timer I spent untimed time deciding what impact should mean and what I'd cut — the attached plan is that design output.*

### Time breakdown (catalogued, not subtracted)

Derived from `status/*.log` + `git log --format='%h %ad %s' --date=format:'%H:%M'` — every milestone is timestamped by both. Fill at submission:

| Phase | Wall-clock | Bound by |
|---|---|---|
| Contracts + lead tooling (L1–L2) | `_____` | build |
| GitHub catalog walk + reconciliation (D1) | `_____` | **GitHub API** — corpus landed ~6× the plan's estimate (~___k merged PRs vs ~2k planned; PostHog merges 100+/day) |
| Triage all PRs (D2) | `_____` | LLM throughput |
| Enrich + deep-rate (D3) | `_____` | GitHub API + LLM |
| Score, verify, adjudicate, publish (L4–L5) | `_____` | build + human audit |
| UI real-data bind + deploys (F1–F2, L3/L5) | `_____` | build |
| Adversarial Codex gates (every milestone) | `_____` (sum) | deliberate quality overhead |

One-line framing for the description: *Total includes ~___ min of GitHub API wall-clock fetching the full ___k-PR corpus (the dataset was ~6× larger than planned — completeness was non-negotiable) and ~___ min of per-milestone adversarial review gates; the decomposition is catalogued in the attached status logs and git timeline.*

## Approach summary (10,000-char question — story draft, fill [BLANKS] from real run)

> **Defining impact.** The brief warns that lines, commits, and PR counts don't define impact — so the first decision was what does. I settled on *GitHub-observable impact*: an evidence-backed portfolio of a contributor's few most consequential changes, rated on four dimensions — consequence, reach, leverage, and risk reduction — where every rating carries a one-line justification and a clickable GitHub citation. Rank = best contribution + 0.5×second + 0.25×third, so forty mediocre PRs can never mechanically beat three consequential ones. The exact arithmetic renders per contributor on the dashboard ("Portfolio 4.31 = 2.75 (PR #…) + 0.5×2.25 + 0.25×1.75"), because a score nobody can decompose is the red flag the brief calls out.
>
> **Designing before building.** I spent untimed planning deciding what impact should mean and what to cut — that design doc is attached, and the reported timer covers the build only. Before writing code I red-teamed the plan twice: a 14-agent adversarial workflow (six attack lenses, refutation-verified) and an independent OpenAI Codex review. Of 100+ raw findings, the one that survived adversarial refutation was decisive: my 0–3 triage scale produced only 17 possible provisional scores across ~2,000 contributors — shortlist membership would have been decided by array sort order. The fix (0–5 anchored scale, deterministic tiebreaks, include-all-boundary-ties) went in before the timer started. During the run, that exact tie-storm materialized — ranks 3–10 all provisionally tied — and the tiebreak absorbed it.
>
> **The build.** Three parallel Claude Code sessions with strict directory ownership — Lead (contracts, scoring, verification, deploys), Data (ingestion, triage, deep-rating), Frontend — coordinated through milestone logs, with one non-negotiable boundary: **code counts, LLM judges.** Deterministic TypeScript does fetching, cursor pagination, dedup, count reconciliation, bot exclusion, tiebreaks, and all score arithmetic; LLMs judge only significance and dimension ratings, and every agent output is Zod-schema-validated or discarded. An agent never decides whether the dataset is complete. After every milestone, every session ran a scoped adversarial Codex review of its own diff — those gates caught, among others, a ranking-sort bug that violated the published formula and a fixture that could have overwritten production data.
>
> **What actually happened (the honest part).** The corpus came in 5.4× the estimate: 11,680 merged PRs in the frozen window, not ~2,000 — PostHog merges 100+ PRs/day. The catalog fetch took ~16 minutes of GitHub wall-clock, fully overlapped with frontend and tooling work; reconciliation against GitHub Search matched **exactly** (11,680 = 11,680, query recorded in the UI). Triage scaled from 8 to 24 parallel workers — all 10,849 human-authored PRs individually judged against six fixed anchor PRs, with per-worker calibration drift of just 1.98–2.20 mean significance. A completeness guard fired mid-run exactly as designed: a hot PR with 50+ reviews tripped the nested-pagination assertion, and enrichment was rewritten to drain every connection to exhaustion. When Claude usage limits ran low, deep rating pivoted to Codex as the single judge (identical prompt + anchors per call) — which accidentally *strengthened* the design: GPT judges, Claude verifies, so the verification pass became genuinely cross-model. A human adjudication gate expanded the deep-rated pool from 10 to 25 candidates after reviewing near-misses the portfolio rule had excluded — including a PR cutting events storage 70–80% — so "why isn't X in the top 5?" is answered with deep evidence, not a shrug.
>
> **Verification.** Fabricated citations can't survive publication: every evidence URL must resolve inside the fetched corpus, "fact" labels are mechanically downgraded to "inference" unless the justification quote-matches fetched text, and below-high-confidence counterfactuals are stripped by code. A [14]-agent verifier workflow then checked every rating — [N] verdicts, evidence-first to avoid circularity — and [N] flags were human-adjudicated before publish. The whole L4→L5 chain was dress-rehearsed on synthetic data before real data arrived, which caught two more bugs at zero cost. Five mechanical gates (reconciliation, schema+citations, verifier coverage, bundle secrets/size, incognito load) sat between the pipeline and the production URL.
>
> **Result.** Top 5: [LOGINS]. The dashboard is a static, versioned, machine-readable snapshot — no backend, no secrets, read-only by architecture, loads in ~1s. Ranks 6–[N] are published for comparison; the methodology drawer shows the live rubric, the funnel (11,680 → 10,849 → 25 → 5), exclusions per bot account, and the signals I deliberately did *not* score (churn, code survival, review stewardship, AI attribution, streaks) with reasons. Beyond scope but already built: a deterministic code-survival engine (git-blame line attribution over the window, who-superseded-whom graph) as the designed next layer, and the snapshot contract doubles as the API a future MCP/agent surface would consume.
>
> **Time.** Total: [TIMER]. The breakdown is catalogued (status logs + git timeline attached): ~16 min GitHub-bound fetch (overlapped), ~[N] min triage, ~[N] min deep rating, ~[N] min adversarial gates — deliberate quality overhead I'd spend again.

## Upload slots (5 × 25 MB) — final packet

1. `02-plan.md` — the red-teamed execution plan (the untimed design-phase output; referenced by the approach summary). Other planning docs (runbook, tab prompts, survival plan, glossary) stay in the repo — the sessions show them being used; no need to burn slots.
2. Session exports zip A (Lead + Data tabs) — **SECRET-SCAN EXTRACTED FILES FIRST** (patterns below)
3. Session exports zip B (Frontend tab + planning session) — same scan
4. Dashboard screenshot (final production URL, real data)
5. `evidence.zip` — README.md + status/*.log (milestone + adverse-gate trail) + `git log --format='%h %ad %s' --date=format:'%H:%M' > git-timeline.txt` (the timestamp trail backing the time breakdown)

## Pre-submit checklist (gate 5, from 02-plan.md §6)

- [ ] Incognito: production URL loads, top 5 renders, NO fixture banner
- [ ] Contributor click swaps panel; accordion expands
- [ ] Methodology drawer opens; next-five table present
- [ ] One evidence link clicks through to a real PostHog PR
- [ ] Resize to 1280×700 — no horizontal scroll
- [ ] Devtools network tab: same-origin requests only
- [ ] Load comfortably under 10 s
- [ ] Session exports secret-scanned — scan EXTRACTED files (not zip bytes), patterns: `ghp_|gho_|github_pat_|sk-|vercel.*token|AKIA|Bearer |authorization:`
- [ ] Stale-fixture sweep: deployed HTML + JSON contain no "FIXTURE", no fixture-* logins, `"fixture": false` only
- [ ] Dashboard URL filled in above, clickable, and matches the verified production alias
- [ ] `grep -E '_____|___ ' submission.md` returns ONLY this line (no unfilled placeholders)
- [ ] Timer stopped, time recorded
