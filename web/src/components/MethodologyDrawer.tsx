import { useEffect, useRef } from "react";
import type { ImpactSnapshot } from "../lib/schemas";
import { fmtInt, fmtScore } from "../lib/format";

interface MethodologyDrawerProps {
  snapshot: ImpactSnapshot;
  onClose: () => void;
}

const DIMENSION_LABELS: ReadonlyArray<{
  key: "consequence" | "reach" | "leverage" | "riskReductionQuality";
  label: string;
}> = [
  { key: "consequence", label: "Consequence" },
  { key: "reach", label: "Reach" },
  { key: "leverage", label: "Leverage" },
  { key: "riskReductionQuality", label: "Risk reduction & execution quality" },
];

export function MethodologyDrawer({ snapshot, onClose }: MethodologyDrawerProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const opener = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [onClose]);

  const { rubric, counts } = snapshot;
  const candidates = snapshot.top5.length + snapshot.nextConsidered.length;

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Methodology">
        <div className="drawer-head">
          <h2>Methodology</h2>
          <button type="button" ref={closeRef} className="drawer-close" onClick={onClose}>
            Close ✕
          </button>
        </div>
        <div className="drawer-body">
          <p className="methodology-note">{snapshot.methodologyNote}</p>

          <h3>Rubric (v{rubric.version})</h3>
          <p className="formula">Contribution score: {rubric.contributionScoreFormula}</p>
          <p className="formula">Portfolio: {rubric.portfolioFormula}</p>
          <table className="drawer-table">
            <thead>
              <tr>
                <th>Dimension</th>
                <th className="num">Weight</th>
              </tr>
            </thead>
            <tbody>
              {DIMENSION_LABELS.map(({ key, label }) => (
                <tr key={key}>
                  <td>{label}</td>
                  <td className="num">{rubric.dimensions[key]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="formula">
            Portfolio weights: best ×{rubric.portfolioWeights[0]}, second ×
            {rubric.portfolioWeights[1]}, third ×{rubric.portfolioWeights[2]}
          </p>

          <h3>Funnel</h3>
          <p>
            {fmtInt(counts.triaged)} merged PRs triaged → {fmtInt(counts.deepRated)}{" "}
            contributions deep-rated across {candidates} candidates → {snapshot.top5.length}{" "}
            published
          </p>
          {snapshot.usedFallbackShortlist && (
            <p className="fallback-note">
              The shortlist was produced by the pre-declared deterministic fallback (triage
              fan-out stalled), not the LLM triage pass.
            </p>
          )}

          <h3>Next five considered (ranks 6–10)</h3>
          <table className="drawer-table">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Contributor</th>
                <th className="num">Portfolio</th>
                <th>Best PR</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.nextConsidered.map((n, i) => (
                <tr key={n.login}>
                  <td>{snapshot.top5.length + i + 1}</td>
                  <td>{n.login}</td>
                  <td className="num">{fmtScore(n.portfolioScore)}</td>
                  <td>
                    <a href={n.bestPrUrl} target="_blank" rel="noopener noreferrer">
                      {n.bestPrUrl.replace("https://github.com/PostHog/posthog/pull/", "#")} ↗
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <h3>Eligibility & exclusions</h3>
          <p>
            Reconciliation: {fmtInt(counts.preExclusionLocal)} unique merged PRs locally vs{" "}
            {fmtInt(counts.searchCount)} via GitHub Search for the identical window.{" "}
            {fmtInt(counts.ghostPrs)} PRs by deleted accounts tallied separately.
          </p>
          <p className="query">
            <code>{snapshot.reconciliationQuery}</code>
          </p>
          <table className="drawer-table">
            <thead>
              <tr>
                <th>Excluded account</th>
                <th>Reason</th>
                <th className="num">PRs</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.exclusions.map((e) => (
                <tr key={e.login}>
                  <td>{e.login}</td>
                  <td>{e.reason}</td>
                  <td className="num">{fmtInt(e.prCount)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h3>Signals considered, not scored</h3>
          <table className="drawer-table">
            <thead>
              <tr>
                <th>Signal</th>
                <th>Would measure</th>
                <th>Why excluded</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.signalsNotScored.map((s) => (
                <tr key={s.signal}>
                  <td>{s.signal}</td>
                  <td>{s.wouldMeasure}</td>
                  <td>{s.whyExcluded}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </aside>
    </>
  );
}
