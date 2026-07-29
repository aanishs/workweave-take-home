import type { ImpactSnapshot } from "../lib/schemas";
import { fmtDate, fmtDateTime, fmtInt } from "../lib/format";

interface HeaderProps {
  snapshot: ImpactSnapshot;
  onOpenMethodology: () => void;
}

export function Header({ snapshot, onOpenMethodology }: HeaderProps) {
  const { window: w, counts } = snapshot;
  return (
    <header className="header">
      <div className="header-title">
        <h1>PostHog contributor impact</h1>
        <p className="framing">GitHub-observable impact, not total performance</p>
      </div>
      <div className="header-meta">
        <span>
          Window {fmtDate(w.cutoff)} → {fmtDate(w.runStartedAt)} (UTC)
        </span>
        <span className="meta-sep" aria-hidden="true">
          ·
        </span>
        <span>
          {fmtInt(counts.analyzed)} merged PRs analyzed, {fmtInt(counts.botPrsExcluded)} bot PRs
          excluded
        </span>
        <span className="meta-sep meta-low" aria-hidden="true">
          ·
        </span>
        <span className="meta-low">Snapshot {fmtDateTime(snapshot.generatedAt)}</span>
      </div>
      <button type="button" className="btn-methodology" onClick={onOpenMethodology}>
        Methodology
      </button>
    </header>
  );
}
