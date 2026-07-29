# Code Survival — Two-Layer Design (post-submission)

**Status:** designed, deliberately NOT in the timed build. The published dashboard keeps
line-level survival in "Signals considered, not scored"; this plan is the graduation path.
**Sequencing:** after gate 5 + submission. Nothing here touches the frozen rubric v1.0.

## The question it answers

Did a contribution's code persist, get built upon, or get replaced — and *why*?
Raw churn is uninterpretable (the red-team's objection stands: high rework can be
iteration or thrash). The design splits it: **code measures survival, an LLM
classifies the meaning of non-survival, and only explicitly-attributed defect
replacement ever counts against anyone.**

## Layer 1 — deterministic (code counts)

Key enabler: PostHog squash-merges — one PR = one commit, so blame attribution
to a PR is a direct lookup, not hunk archaeology.

1. `git clone --shallow-since=<window.cutoff - 30d>` of PostHog/posthog (one-time,
   ~minutes; 30d pre-window buffer so blame doesn't hit the shallow boundary for
   in-window edits to slightly-older lines).
2. For each shortlisted contribution (we already hold files + patches from Pass B):
   - Map PR → squash commit SHA (GraphQL `mergeCommit`).
   - `git blame HEAD -- <touched files>`: **survivalRatio** = lines still attributed
     to the PR's commit ÷ lines the PR added. Exclude generated files, lockfiles,
     snapshots by path pattern (the same noise classes the red-team flagged).
   - For non-surviving lines: `git log --since=<mergedAt> -- <files>` intersected
     with the PR's hunks → the **overwriting PRs** (again squash commits → PR numbers,
     which must resolve in our corpus or be fetched).
   - Emit per contribution: `survivalRatio`, `overwrittenLines`, `daysToFirstOverwrite`,
     `topOverwritingPrs[]` (number, url, mergedAt).

All arithmetic, all citable, zero judgment. Output: `data/analysis/survival.json`.

## Layer 2 — LLM classification (LLM judges)

Only for contributions below a survival threshold (say <0.6) — the interesting cases.
Judge input: the original PR's summary + each overwriting PR's title/body/diff summary
(untrusted text, delimited). One classification per overwrite relationship:

| Class | Meaning | Scoring effect |
|---|---|---|
| `iteration-on-top` | extended/refactored while preserving intent | **positive** leverage evidence ("built upon") |
| `direction-change` | approach replaced by an org/product decision | neutral — not an author failure |
| `defect-replacement` | replaced because it was broken | negative evidence into risk-reduction — ONLY with explicit citation |
| `churn-noise` | codegen/formatting/lockfile/mechanical | excluded from the ratio retroactively |

Rules carried over from the existing methodology: every classification cites the
overwriting PR URL; schema-validated (Zod) or discarded; absence of overwrite still
proves nothing; `defect-replacement` follows the negative-evidence bar (explicit
attribution or it doesn't count).

## Where it surfaces

- Snapshot: optional `survival` field per contribution (like `pulse` — absence never
  blocks publish or render): ratio, classification summary, citations.
- UI: small survival bar on the contribution card; tooltip lists overwriting PRs with
  their classifications. `iteration-on-top` renders as a *positive* ("built upon by #N").
- Rubric: NOT a formula term in v1.x. Classifications feed the risk-reduction dimension
  as citable evidence on future runs. Graduation to a weighted term requires validation:
  classify a human-labeled sample, measure agreement, then decide.
- The "Signals considered, not scored" entry updates from "excluded: exceeds budget" to
  "measured as context: two-layer survival (see methodology)" — honest history preserved.

## Cost estimate

Clone ~5–10 min (one-time) · blame pass over ~75 contributions' files ~10 min ·
LLM classification only on the low-survival subset (likely 10–25 calls) · UI ~30 min.
Fits in one sitting; fully idempotent against the frozen window.
