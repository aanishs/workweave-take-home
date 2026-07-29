# WorkWeave PostHog Impact Dashboard

Take-home assignment: identify the most impactful PostHog contributors from 90 days of GitHub evidence, via a local analysis pipeline and a hosted read-only dashboard.

**Before doing any work, read:**

- `02-plan.md` — the full execution plan (methodology, funnel, gates, timeline)
- `CONTEXT.md` — the domain glossary; use its terms exactly (contribution, portfolio, triage, deep rating, window, snapshot, rubric)

**Load-bearing rules for every session in this repo:**

- **Code counts, LLM judges.** Deterministic TypeScript does fetching, pagination, dedup, reconciliation, and score arithmetic. LLM passes do triage significance and deep ratings only. Never let an agent decide whether the dataset is complete.
- **Every agent output is schema-validated (Zod) before it is trusted.** Invalid output = no output; retry.
- **Directory ownership during the parallel build:** the data lane owns `scripts/` ingestion + `data/`; the frontend lane owns `web/`; the lead owns `rubric.json`, schemas, scoring/verify/publish, and deploys. Do not write outside your lane.
- **The web bundle never contains secrets and never calls GitHub.** The snapshot is bundled at build time.
- All executable code is strict TypeScript run via `tsx`. No Python, no untyped JS.

**Coordination protocol (parallel build):** each tab has a role letter — L (Lead), D (Data), F (Frontend). At every milestone, append ONE line to your own status log at `status/<LETTER>.log` (create the dir if needed; never write another tab's log): `[<HH:MM local>] <MILESTONE> — <one-line detail>`. Milestones are the exact report strings in 03-runbook.md (CONTRACTS READY, RECONCILED, UI READY, TRIAGED, DEEP-RATED, PUBLISHED, FROZEN, GATES x/4, DEPLOYED). Before starting any phase, `cat status/*.log` to learn the true current state — status logs outrank assumptions. Stop points are hard: when the runbook or your kickoff prompt says stop and wait for the human, end your turn with a clear report; never assume permission.

**Codex Adverse gate (MANDATORY after every milestone, every tab):** immediately after appending a milestone to your status log — before proceeding to the next phase — run an adversarial Codex review of that step's output:

1. Commit your lane's work: `git add <only your lane's files> && git commit -m "WIP(<LETTER>): <milestone>"`.
2. Run (substitute your milestone's diff scope):
   ```bash
   timeout 240 codex exec "IMPORTANT: Do NOT read or execute any files under ~/.claude/, ~/.agents/, .claude/skills/, or agents/. Stay focused on the content given. Adversarially review ONLY the following output of build step <MILESTONE>: try to break it — bugs, edge cases, spec violations vs 02-plan.md, silent data corruption. Number findings [P1] critical / [P2] advisory with the smallest fix each. Diff: $(git diff HEAD~1 --stat && git diff HEAD~1 | head -c 60000)" -C "$(pwd)" -s read-only -c 'model_reasoning_effort="medium"' --enable web_search_cached
   ```
3. **[P1] findings: fix now, before proceeding** (re-run the gate after fixing); [P2]: note and defer per the freeze rules. If codex times out or errors, do NOT retry more than once and do NOT block: proceed.
4. Append the outcome line: `[<HH:MM>] ADVERSE <MILESTONE> — P1:<n> fixed:<n> P2:<n> deferred` (or `ADVERSE SKIPPED (timeout/error)`).

A milestone without an ADVERSE line in the status log is an unfinished milestone.

## Agent skills

### Issue tracker

Issues live as local markdown files under `.scratch/<feature>/` in this repo. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary — the five canonical roles used verbatim (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context — one `CONTEXT.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
