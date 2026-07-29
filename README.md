# PostHog Contributor Impact — 90-Day Evidence Dashboard

Who were the most impactful PostHog contributors in the last 90 days — with every
conclusion clickable back to its GitHub evidence?

**Live dashboard:** https://posthog-impact-aanishs-projects.vercel.app · **Assignment:** WorkWeave take-home

**Result:** top 5 = benjackwhite · daniloc · sortafreel · webjunkie · Gilbert09, from 11,680 merged PRs (reconciled exactly), 10,849 individually triaged, 25 deep-rated, 300 cross-model verification verdicts. Build time: 2 h 55 min, fully decomposed in `submission.md`.

![Dashboard — evidence-cited top 5 with per-dimension ratings, score math, and repo pulse](docs/img/dashboard-2.jpg)

![Code flow — how the window's code evolved (supersession map; descriptive only, never a score input)](docs/img/dashboard-1.jpg)

## How impact is measured (not lines, not counts)

**GitHub-observable impact** — an evidence-backed portfolio, never activity volume:

```
Ingest ALL merged PRs in a frozen 90-day window        (11,680 — reconciled exactly
  → exclude bots (831, disclosed per account)            against GitHub Search)
  → LLM-triage every human PR against anchored examples (10,849, significance 0–5)
  → shortlist by provisional portfolio + deterministic tiebreaks
  → deep-rate top candidates: consequence / reach / leverage / risk-reduction,
    each 0–3 with a one-line justification + evidence URL   (single judge, anchored)
  → rank by portfolio: best + 0.5×second + 0.25×third   (volume can never win)
  → publish top 5, with ranks 6+ shown for comparison
```

Every rating's citation must resolve inside the fetched corpus (a fabricated URL
cannot pass), "fact" labels are auto-downgraded to "inference" unless the
justification quote-matches fetched text, and an independent cross-model verifier
checked every claim before publication.

## Load-bearing design rules

- **Code counts, LLM judges.** Fetching, pagination, dedup, reconciliation, exclusion,
  tiebreaks, and all score arithmetic are deterministic TypeScript. LLMs judge
  significance and dimension ratings — nothing else. An agent never decides whether
  the dataset is complete.
- **Every agent output is schema-validated (Zod) or discarded and retried.**
- **The published snapshot is the entire data plane** — static, versioned,
  machine-readable (`/data/impact.snapshot.json`). No backend, no secrets, no
  GitHub calls from the browser. Read-only by architecture.
- **Adversarial gates:** the plan was red-teamed pre-build (14-agent attack/refute
  workflow + independent Codex review); every build milestone then passed a scoped
  adversarial Codex review before the next step.

## Repo map

```
02-plan.md            execution plan (v3, post-red-team)     03-runbook.md   3-tab parallel runbook
05-survival-plan.md   code-survival design (Layer 1 built)   CONTEXT.md      domain glossary
rubric.json           weights, formulas, tiebreaks — displayed live in the UI
scripts/              fetch → triage → deep-rate → score → verify → publish (+ pulse, survival)
web/                  Vite/React dashboard; src/lib/schemas.ts is the single source of truth
data/                 raw → normalized → analysis → published (only published/ ships)
status/               per-tab milestone logs with adversarial-gate outcomes
```

## Run it

```bash
npm install && cd web && npm install && cd ..
npx vitest run                 # scoring semantics + schema round-trips (28 tests)
npx tsx scripts/fetch.ts       # catalog + reconcile (needs gh auth)
npx tsx scripts/triage.ts      # full-coverage anchored triage (parallel agent fan-out)
npx tsx scripts/score.ts       # deterministic ranking
npx tsx scripts/publish.ts     # gates: corpus citations, fact downgrades, verifier coverage
cd web && npm run dev          # dashboard on :5173
```

Bots excluded by actor type + named blocklist (disclosed in-UI). Association ≠
employment — "at PostHog" means "in the PostHog repo," stated on the dashboard.
Signals considered but deliberately not scored (churn, survival, review stewardship,
AI attribution, streaks) are listed in the methodology drawer with reasons.
