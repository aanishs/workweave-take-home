import { useState } from "react";
import type {
  ContributorPortfolio,
  DimensionRating,
  RatedContribution,
} from "../lib/schemas";
import { fmtCompact, fmtDate, fmtIterationIntensity, fmtScore } from "../lib/format";
import { IconChevron, IconExternal } from "./icons";

const ITERATION_INTENSITY_EXPLAINER =
  "Sum of per-commit additions ÷ net additions. How much the code was reworked on its way to merge — higher = more iteration during review. Ambiguous by nature (thorough iteration vs churn); context only, never scored.";

const CODE_SURVIVAL_EXPLAINER =
  "Share of this contributor's window-added lines still present in HEAD per git blame. Low values often mean heavy iteration — e.g. benjackwhite's largest supersession is his own later PR replacing 59k of his own lines (see code-flow graph). Uninterpreted; never enters any score.";

const DIMENSION_LABELS: ReadonlyArray<{
  key: "consequence" | "reach" | "leverage" | "riskReductionQuality";
  label: string;
}> = [
  { key: "consequence", label: "Consequence" },
  { key: "reach", label: "Reach" },
  { key: "leverage", label: "Leverage" },
  { key: "riskReductionQuality", label: "Risk reduction & quality" },
];

interface EvidencePanelProps {
  contributor: ContributorPortfolio;
}

/**
 * One contributor's evidence. Mount with key={login} so the accordion resets
 * to the best contribution on every selection swap.
 */
export function EvidencePanel({ contributor }: EvidencePanelProps) {
  const [expandedPr, setExpandedPr] = useState<number | null>(
    contributor.contributions[0]?.prNumber ?? null
  );

  return (
    <section className="panel" aria-label={`Evidence for ${contributor.login}`}>
      <div className="panel-head">
        <div className="panel-id">
          <h2 className="panel-login">
            <span className="panel-rank">#{contributor.rank}</span>{" "}
            {contributor.login}
          </h2>
          <span className="pill pill-assoc">
            {contributor.association.toLowerCase().replace(/_/g, " ")}
          </span>
        </div>
        <p className="panel-thesis">{contributor.impactThesis}</p>
        <div className="score-card">
          <div>
            <span className="score-num num">{fmtScore(contributor.portfolioScore)}</span>
            <span className="score-label">portfolio score</span>
          </div>
          <p className="computed-line" title="Computed from the rubric's portfolio weights">
            <span className="score-math-label">Score math:</span>{" "}
            {contributor.computedLine}
          </p>
        </div>
        {contributor.tieNote !== undefined && (
          <p className="tie-note">
            <span className="pill pill-tie">tie</span> {contributor.tieNote}
          </p>
        )}
        <p className="panel-context">
          Also reviewed {contributor.reviewedCount} of the window&rsquo;s merged
          PRs — context, not part of the ranking
        </p>
        {contributor.unscoredSignals?.codeSurvivalRatio != null &&
          Number.isFinite(contributor.unscoredSignals.codeSurvivalRatio) &&
          contributor.unscoredSignals.codeSurvivalRatio >= 0 &&
          contributor.unscoredSignals.codeSurvivalRatio <= 1 && (
            <p className="panel-context" title={CODE_SURVIVAL_EXPLAINER}>
              Code survival:{" "}
              {Math.round(contributor.unscoredSignals.codeSurvivalRatio * 100)}% (
              {fmtCompact(contributor.unscoredSignals.survivingLines)} of{" "}
              {fmtCompact(contributor.unscoredSignals.windowAdditions)} added
              lines still in HEAD) — context, not part of the ranking
            </p>
          )}
      </div>

      <h3 className="section-label">Top contributions</h3>
      <div className="accordion">
        {contributor.contributions.slice(0, 3).map((c) => (
          <ContributionItem
            key={c.prNumber}
            contribution={c}
            expanded={expandedPr === c.prNumber}
            onToggle={() =>
              setExpandedPr(expandedPr === c.prNumber ? null : c.prNumber)
            }
          />
        ))}
      </div>
    </section>
  );
}

interface ContributionItemProps {
  contribution: RatedContribution;
  expanded: boolean;
  onToggle: () => void;
}

function ContributionItem({ contribution: c, expanded, onToggle }: ContributionItemProps) {
  const regionId = `contribution-${c.prNumber}`;
  return (
    <div className={`acc-item${expanded ? " expanded" : ""}`}>
      <button
        type="button"
        className="acc-header"
        aria-expanded={expanded}
        aria-controls={regionId}
        onClick={onToggle}
      >
        <span className="acc-chevron">
          <IconChevron />
        </span>
        <span className="acc-title">
          <span className="acc-pr num">#{c.prNumber}</span> {c.title}
        </span>
        <span className="acc-meta">
          <span className="acc-date">{fmtDate(c.mergedAt)}</span>
          <span className="acc-score num">{fmtScore(c.contributionScore)}</span>
        </span>
      </button>
      {expanded && (
        <div id={regionId} className="acc-body" role="region">
          <div className="dims">
            {DIMENSION_LABELS.map(({ key, label }) => (
              <Dimension
                key={key}
                label={label}
                rating={c.deepRating[key]}
                contributionUrl={c.url}
              />
            ))}
          </div>
          {c.negativeEvidence.length > 0 && (
            <ul className="negative-evidence">
              {c.negativeEvidence.map((n) => (
                <li key={n.url}>
                  <span className="pill pill-negative">negative evidence</span>{" "}
                  <a href={n.url} target="_blank" rel="noopener noreferrer">
                    {n.note} <IconExternal />
                  </a>
                </li>
              ))}
            </ul>
          )}
          {c.deepRating.counterfactual !== undefined && (
            <p className="counterfactual">
              <span className="basis-inference">inference</span> If this
              hadn&rsquo;t shipped: {c.deepRating.counterfactual}
            </p>
          )}
          {c.evidenceRefs !== undefined && (
            <p className="evidence-refs">
              <span className="evidence-refs-label">Evidence:</span>{" "}
              <a
                href={`${c.url}/files`}
                target="_blank"
                rel="noopener noreferrer"
                title="Open the diff on GitHub"
              >
                {c.evidenceRefs.changedFiles} files changed <IconExternal />
              </a>
              {c.evidenceRefs.reviewThreads > 0 && (
                <>
                  {" · "}
                  <a
                    href={c.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Open the review conversation on GitHub"
                  >
                    {c.evidenceRefs.reviewThreads} review threads <IconExternal />
                  </a>
                </>
              )}
              {c.evidenceRefs.checkState !== null && (
                <>
                  {" · "}
                  <a
                    href={`${c.url}/checks`}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Open CI checks on GitHub"
                  >
                    checks {c.evidenceRefs.checkState.toLowerCase()} <IconExternal />
                  </a>
                </>
              )}
              {c.evidenceRefs.crossReferencedPrs > 0 && (
                <>
                  {" · "}
                  <span title="Merged PRs inside the analyzed window that reference this one">
                    {c.evidenceRefs.crossReferencedPrs} related PRs in window
                  </span>
                </>
              )}
              {c.evidenceRefs.linkedIssues.map((li) => (
                <span key={li.number}>
                  {" · "}
                  <a
                    href={li.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={li.title}
                  >
                    closes #{li.number} <IconExternal />
                  </a>
                </span>
              ))}
            </p>
          )}
          <div className="acc-footer">
            <span title={ITERATION_INTENSITY_EXPLAINER}>
              Iteration intensity:{" "}
              <strong
                className="num"
                title={
                  c.iterationIntensity === null
                    ? ITERATION_INTENSITY_EXPLAINER
                    : `${c.iterationIntensity} — ${ITERATION_INTENSITY_EXPLAINER}`
                }
              >
                {fmtIterationIntensity(c.iterationIntensity)}
              </strong>
            </span>
            <a href={c.url} target="_blank" rel="noopener noreferrer">
              View PR on GitHub <IconExternal />
            </a>
          </div>
        </div>
      )}
    </div>
  );
}

/** Adjudication disclosures ([ADJUDICATED 2→1: …]) stay visible by design;
 *  the bracketed suffix just renders muted. */
function renderJustification(text: string) {
  const m = /^([\s\S]*?)(\[ADJUDICATED[^\]]*\])\s*$/.exec(text);
  if (!m || m[1] === undefined || m[2] === undefined) return text;
  return (
    <>
      {m[1]}
      <span className="adjudication-note">{m[2]}</span>
    </>
  );
}

interface DimensionProps {
  label: string;
  rating: DimensionRating;
  /** The contribution's own PR URL — the card's "View PR" already covers it. */
  contributionUrl: string;
}

function Dimension({ label, rating, contributionUrl }: DimensionProps) {
  // Show a per-rating link ONLY when it cites something other than this
  // contribution's own PR. Repeating the same link on all four dimensions is
  // noise; the shared citation is covered by the Evidence row below.
  // Full-string compare on purpose: a #fragment deep link into the same PR is
  // distinct evidence and must stay visible.
  const showEvidence = rating.evidenceUrl !== contributionUrl;
  return (
    <div className="dim">
      <div className="dim-head">
        <span className="dim-label">{label}</span>
        <span className="dots" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span key={i} className={`dot${i < rating.rating ? " on" : ""}`} />
          ))}
        </span>
        <span className="dim-rating num">{rating.rating}/3</span>
      </div>
      <p className="dim-just">
        {renderJustification(rating.justification)}{" "}
        {rating.basis === "fact" ? (
          <span className="pill pill-fact">fact</span>
        ) : (
          <span className="basis-inference">inference</span>
        )}
        {showEvidence && (
          <>
            {" "}
            <a
              href={rating.evidenceUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`View evidence for ${label.toLowerCase()}`}
              title={rating.evidenceUrl}
            >
              view evidence <IconExternal />
            </a>
          </>
        )}
      </p>
    </div>
  );
}
