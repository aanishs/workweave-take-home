import { useEffect, useRef } from "react";
import type { ImpactSnapshot } from "../lib/schemas";
import { fmtInt, fmtScore } from "../lib/format";
import { IconClose, IconExternal } from "./icons";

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
  const drawerRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Escape closes; Tab is trapped inside; focus returns to the trigger on
  // close (DESIGN.md §6 overlay contract).
  useEffect(() => {
    const opener = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key !== "Tab") return;
      const root = drawerRef.current;
      if (!root) return;
      const focusables = Array.from(
        root.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")
      );
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      if (active !== null && !root.contains(active)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [onClose]);

  const { rubric, counts } = snapshot;
  const candidates = snapshot.top5.length + snapshot.nextConsidered.length;

  // Competition numbering, seeded from the last published top-5 rank so a
  // boundary tie shares its rank. Scores are a two-decimal contract — compare
  // integer keys, never raw floats.
  const keyOf = (s: number) => Math.round(s * 100);
  const lastTop5 = [...snapshot.top5].sort((a, b) => a.rank - b.rank).at(-1);
  let prevKey = lastTop5 !== undefined ? keyOf(lastTop5.portfolioScore) : Number.NaN;
  let prevRank = lastTop5?.rank ?? 0;
  const rankedNext = snapshot.nextConsidered.map((n, i) => {
    const k = keyOf(n.portfolioScore);
    const rank = k === prevKey ? prevRank : snapshot.top5.length + 1 + i;
    prevKey = k;
    prevRank = rank;
    return { ...n, rank };
  });

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <aside
        ref={drawerRef}
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Methodology"
      >
        <div className="drawer-head">
          <h2>Methodology</h2>
          <button
            type="button"
            ref={closeRef}
            className="drawer-close"
            aria-label="Close methodology"
            onClick={onClose}
          >
            Close <IconClose />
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

          {rankedNext.length > 0 && (
            <>
              <h3>Next considered (ranks {rankedNext[0]!.rank}+)</h3>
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
                  {rankedNext.map((n) => (
                    <tr key={n.login}>
                      <td className="num">{n.rank}</td>
                      <td>{n.login}</td>
                      <td className="num">{fmtScore(n.portfolioScore)}</td>
                      <td>
                        <a href={n.bestPrUrl} target="_blank" rel="noopener noreferrer">
                          {n.bestPrUrl.replace(
                            "https://github.com/PostHog/posthog/pull/",
                            "#"
                          )}{" "}
                          <IconExternal />
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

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
