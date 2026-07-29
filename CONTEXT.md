# PostHog Impact Dashboard

Analysis pipeline and read-only dashboard that identifies the most impactful PostHog contributors from 90 days of GitHub evidence, for the WorkWeave take-home assignment.

## Language

**GitHub-observable impact**:
The impact a contributor's work plausibly had, as supportable by public GitHub evidence alone. Never total impact or a performance score.
_Avoid_: performance, productivity score, engineer value

**Contribution**:
One merged PR plus its linked evidence (issues, reviews, follow-ups). The atomic unit of impact analysis.
_Avoid_: narrative (overloaded), commit, change

**Portfolio**:
A contributor's top-k contributions by rated score, combined with diminishing weights. The basis of rank — never a sum over all activity.
_Avoid_: total output, activity

**Triage**:
The cheap batched LLM pass that assigns every merged PR in the window a significance rating (0–5, against fixed anchor examples) plus a one-line reason. Full coverage; not the ranking.
_Avoid_: filtering, screening

**Deep rating**:
The per-dimension (consequence, reach, leverage, risk reduction & execution quality) 0–3 rating of a shortlisted contribution, by one judge across all candidates; confidence qualifies the whole rating. Every rating requires a one-line justification and an evidence URL from the fetched corpus.
_Avoid_: scoring (ambiguous), evaluation, quality/risk (directionally ambiguous)

**Window**:
The frozen 90-day interval `[cutoff, run_started_at)` all analysis is scoped to.
_Avoid_: period, range

**Snapshot**:
The single versioned, schema-valid JSON artifact behind the dashboard — the entire public data plane, consumable by humans and agents alike.
_Avoid_: database, API response, export

**Negative evidence**:
An explicitly attributed revert or follow-up fix that lowers a contribution's quality/risk rating. Absence of negative evidence proves nothing.
_Avoid_: code survival (deferred concept), churn

**Rubric**:
The single config (`rubric.json`) holding portfolio weights, dimension weights, and funnel sizes. Read by scoring code, displayed in the methodology panel.
_Avoid_: scoring config, settings

**Iteration intensity**:
Sum of per-commit additions divided by a contribution's net additions (zero-denominator → "n/a"). Context for risk-reduction judgment on shortlisted contributions only — never a formula term.
_Avoid_: rework ratio (old name), churn score, thrash
