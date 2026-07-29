import { useState } from "react";
import type {
  ContributorPortfolio,
  DimensionRating,
  RatedContribution,
} from "../lib/schemas";
import { fmtDate, fmtIterationIntensity, fmtScore } from "../lib/format";

const DIMENSION_LABELS: ReadonlyArray<{
  key: "consequence" | "reach" | "leverage" | "riskReductionQuality";
  label: string;
}> = [
  { key: "consequence", label: "Consequence" },
  { key: "reach", label: "Reach" },
  { key: "leverage", label: "Leverage" },
  { key: "riskReductionQuality", label: "Risk reduction & execution quality" },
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
        <h2 className="panel-login">
          <span className="panel-rank">#{contributor.rank}</span> {contributor.login}
          <span className="tag tag-association">{contributor.association}</span>
        </h2>
        <p className="panel-thesis">{contributor.impactThesis}</p>
        <p className="computed-line" title="Computed from the rubric's portfolio weights">
          {contributor.computedLine}
        </p>
        {contributor.tieNote !== undefined && (
          <p className="tie-note">
            <span className="tag tag-tie">tie</span> {contributor.tieNote}
          </p>
        )}
        <p className="panel-context">
          Reviewed {contributor.reviewedCount} of the window&rsquo;s merged PRs{" "}
          <span className="tag tag-context">context — not ranked</span>
        </p>
      </div>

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
        <span className="acc-chevron" aria-hidden="true">
          {expanded ? "▾" : "▸"}
        </span>
        <span className="acc-title">
          <span className="acc-pr">PR #{c.prNumber}</span> {c.title}
        </span>
        <span className="acc-meta">
          <span className="acc-date">{fmtDate(c.mergedAt)}</span>
          <span className="acc-score">{fmtScore(c.contributionScore)}</span>
        </span>
      </button>
      {expanded && (
        <div id={regionId} className="acc-body" role="region">
          <div className="dims">
            {DIMENSION_LABELS.map(({ key, label }) => (
              <Dimension key={key} label={label} rating={c.deepRating[key]} />
            ))}
          </div>
          <div className="acc-footer">
            <span>
              Iteration intensity:{" "}
              <strong>{fmtIterationIntensity(c.iterationIntensity)}</strong>
            </span>
            <a href={c.url} target="_blank" rel="noopener noreferrer">
              View PR on GitHub ↗
            </a>
          </div>
          {c.negativeEvidence.length > 0 && (
            <ul className="negative-evidence">
              {c.negativeEvidence.map((n) => (
                <li key={n.url}>
                  <span className="tag tag-negative">negative evidence</span>{" "}
                  <a href={n.url} target="_blank" rel="noopener noreferrer">
                    {n.note}
                  </a>
                </li>
              ))}
            </ul>
          )}
          {c.deepRating.counterfactual !== undefined && (
            <p className="counterfactual">
              <span className="tag tag-inference">inference</span> Without this:{" "}
              {c.deepRating.counterfactual}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function Dimension({ label, rating }: { label: string; rating: DimensionRating }) {
  return (
    <div className="dim">
      <div className="dim-head">
        <span className="dim-label">{label}</span>
        <span className="dim-rating">{rating.rating}/3</span>
      </div>
      <p className="dim-just">
        {rating.justification}{" "}
        <span className={`tag tag-${rating.basis}`}>{rating.basis}</span>{" "}
        <a href={rating.evidenceUrl} target="_blank" rel="noopener noreferrer">
          evidence ↗
        </a>
      </p>
    </div>
  );
}
