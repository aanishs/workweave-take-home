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

## Short description (fill blanks from real run)

> I treated impact as an evidence-backed portfolio of consequential outcomes — consequence, reach, leverage, and risk reduction — not activity volume. Every merged PostHog PR from a frozen 90-day window (___ PRs) was individually LLM-assessed against anchored examples; the top ___ contributors were deep-rated on cited evidence by a single calibrated judge, and 5 published. Rankings decompose into per-dimension ratings — each with a one-line justification and a direct GitHub link, and the exact arithmetic shown per contributor; a separate verifier independently checked every claim against the evidence (___ verdicts, ___ flags adjudicated), and the methodology panel names the signals I considered and chose not to score. The dashboard is an immutable read-only snapshot — also the machine-readable contract a future agent/MCP surface would consume. The plan was adversarially red-teamed by a 14-agent workflow and an independent Codex review before the build, and every build milestone passed a scoped adversarial Codex gate during it. Reported time covers the timed build; the attached plan is the untimed design work that preceded it.

## Upload slots (5 × 25 MB)

1. `02-plan.md` — the red-teamed execution plan (design phase output)
2. Session exports (Lead + Data tabs), zipped — **SECRET-SCAN FIRST**: `grep -E 'ghp_|gho_|github_pat_|sk-' <files>` must return nothing
3. Session exports (Frontend tab + planning session), zipped — same scan
4. Dashboard screenshot (final production URL, real data)
5. Spare — status logs + git log timeline if useful: `git log --format='%h %ad %s' --date=format:'%H:%M'`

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
