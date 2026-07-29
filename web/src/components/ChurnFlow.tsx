import { useMemo, useState } from "react";
import type { ImpactSnapshot } from "../lib/schemas";
import { fmtInt } from "../lib/format";
import { IconChevron, IconExternal } from "./icons";

type ChurnGraph = NonNullable<ImpactSnapshot["churnGraph"]>;
type Edge = ChurnGraph["topEdges"][number];

const TOP_N_OPTIONS = [5, 10, 25, 50, 100];

/* Arc-diagram geometry (viewBox units; rendered responsive). */
const W = 900;
const BASELINE = 128;
const PAD_X = 70;
const LABEL_Y = BASELINE + 30;
const SVG_H = BASELINE + 42;

const prUrl = (n: number) => `https://github.com/PostHog/posthog/pull/${n}`;

/**
 * Code-flow section: which window PRs superseded lines of which earlier window
 * PRs, as deterministic git-blame data. Neutral vocabulary only (superseded /
 * built upon / evolved) — this is uninterpreted data about real people, shown
 * visually severed from the ranking and never feeding any score. Collapsed by
 * default; renders nothing upstream when churnGraph is absent.
 */
export function ChurnFlow({ graph }: { graph: ChurnGraph }) {
  const [open, setOpen] = useState(false);
  const [minLines, setMinLines] = useState(1);
  const [topN, setTopN] = useState(25);
  const [showSelf, setShowSelf] = useState(true);
  const [hovered, setHovered] = useState<number | null>(null);

  const sliderMax = useMemo(
    () => Math.max(1, ...graph.topEdges.map((e) => e.lines)),
    [graph]
  );

  // Aggregate duplicate (byPr, ofPr) pairs and drop unsafe numeric values so
  // arithmetic downstream can never go non-finite or collide React keys.
  const edges = useMemo(() => {
    const agg = new Map<string, Edge>();
    for (const e of graph.topEdges) {
      if (!Number.isSafeInteger(e.lines)) continue;
      const k = `${e.byPr}->${e.ofPr}`;
      const prev = agg.get(k);
      agg.set(k, prev ? { ...prev, lines: prev.lines + e.lines } : e);
    }
    return [...agg.values()]
      .filter((e) => e.lines >= minLines)
      .sort((a, b) => b.lines - a.lines)
      .slice(0, topN);
  }, [graph, minLines, topN]);

  return (
    <section className="churn" aria-label="Code flow">
      <button
        type="button"
        className="churn-toggle"
        aria-expanded={open}
        aria-controls="churn-body"
        onClick={() => setOpen(!open)}
      >
        <span className={`churn-chevron${open ? " open" : ""}`}>
          <IconChevron />
        </span>
        <span className="churn-title">
          Code flow — how the window&rsquo;s code evolved
        </span>
        <span className="churn-hint">
          supersession map · not part of any score
        </span>
      </button>
      {open && (
        <div id="churn-body" className="churn-body">
          <p className="churn-disclaimer">
            <strong>
              Descriptive only — never a measure of contributor quality and
              never an input to the ranking.
            </strong>{" "}
            {graph.disclaimer}
          </p>

          <div className="churn-self">
            <span className="churn-self-num num">
              {fmtInt(graph.selfIterationLines)}
            </span>{" "}
            lines superseded by their own authors — healthy iteration
          </div>

          <div className="churn-controls">
            <label>
              Min lines
              <input
                type="range"
                min={1}
                max={sliderMax}
                value={minLines}
                onChange={(e) => {
                  setMinLines(Number(e.target.value));
                  setHovered(null);
                }}
              />
              <span className="num">{minLines}</span>
            </label>
            <label>
              Top
              <select
                value={topN}
                onChange={(e) => {
                  setTopN(Number(e.target.value));
                  setHovered(null);
                }}
              >
                {TOP_N_OPTIONS.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              edges
            </label>
            <label>
              <input
                type="checkbox"
                checked={showSelf}
                onChange={(e) => setShowSelf(e.target.checked)}
              />
              Self-iteration for scale
            </label>
          </div>

          {showSelf && (
            <ScaleBars
              selfLines={graph.selfIterationLines}
              crossLines={edges.reduce((a, e) => a + e.lines, 0)}
            />
          )}

          {edges.length === 0 ? (
            <p className="churn-empty">
              No cross-author supersession edges meet the current filters.
            </p>
          ) : (
            <ArcDiagram edges={edges} hovered={hovered} onHover={setHovered} />
          )}

          <EdgeDetail edge={hovered !== null ? edges[hovered] : undefined} />

          <p className="churn-footnote">
            Showing {edges.length} of {fmtInt(graph.totalEdges)} measured
            supersession edges (the snapshot ships the top{" "}
            {graph.topEdges.length} by lines).
          </p>
        </div>
      )}
    </section>
  );
}

/** Self vs shown-cross-author volume, kept apart from the arc picture. */
function ScaleBars({
  selfLines,
  crossLines,
}: {
  selfLines: number;
  crossLines: number;
}) {
  const max = Math.max(selfLines, crossLines, 1);
  const pct = (v: number) => {
    const r = (v / max) * 100;
    return Number.isFinite(r) ? Math.max(0, Math.min(100, r)) : 0;
  };
  return (
    <div className="churn-bars">
      <div className="churn-bar-row">
        <span className="churn-bar-label">self-iteration</span>
        <div className="churn-bar-track">
          <div
            className="churn-bar churn-bar-self"
            style={{ width: `${pct(selfLines)}%` }}
          />
        </div>
        <span className="num churn-bar-num">{fmtInt(selfLines)}</span>
      </div>
      <div className="churn-bar-row">
        <span className="churn-bar-label">cross-author (shown)</span>
        <div className="churn-bar-track">
          <div
            className="churn-bar churn-bar-cross"
            style={{ width: `${pct(crossLines)}%` }}
          />
        </div>
        <span className="num churn-bar-num">{fmtInt(crossLines)}</span>
      </div>
    </div>
  );
}

interface ArcDiagramProps {
  edges: Edge[];
  hovered: number | null;
  onHover: (i: number | null) => void;
}

function ArcDiagram({ edges, hovered, onHover }: ArcDiagramProps) {
  const { authors, xOf, rOf } = useMemo(() => {
    const involvement = new Map<string, number>();
    for (const e of edges) {
      involvement.set(e.byAuthor, (involvement.get(e.byAuthor) ?? 0) + e.lines);
      involvement.set(e.ofAuthor, (involvement.get(e.ofAuthor) ?? 0) + e.lines);
    }
    const authors = [...involvement.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([login, lines]) => ({ login, lines }));
    const maxInv = Math.max(1, ...authors.map((a) => a.lines));
    const xOf = new Map<string, number>();
    authors.forEach((a, i) => {
      const x =
        authors.length === 1
          ? W / 2
          : PAD_X + (i * (W - 2 * PAD_X)) / (authors.length - 1);
      xOf.set(a.login, x);
    });
    const rOf = new Map<string, number>();
    authors.forEach((a) => {
      rOf.set(a.login, 5 + 9 * Math.sqrt(a.lines / maxInv));
    });
    return { authors, xOf, rOf };
  }, [edges]);

  const maxShown = Math.max(1, ...edges.map((e) => e.lines));

  return (
    <svg
      className="churn-svg"
      viewBox={`0 0 ${W} ${SVG_H}`}
      role="group"
      aria-label={`Arc diagram of ${edges.length} supersession edges between ${authors.length} authors`}
    >
      <line
        x1={PAD_X - 30}
        y1={BASELINE}
        x2={W - PAD_X + 30}
        y2={BASELINE}
        className="churn-baseline"
      />
      {edges.map((e, i) => {
        const x1 = xOf.get(e.byAuthor) ?? W / 2;
        const x2 = xOf.get(e.ofAuthor) ?? W / 2;
        // (i % 3) offset separates parallel arcs between the same author pair.
        const h = Math.min(
          104,
          Math.max(26, Math.abs(x2 - x1) * 0.3) + (i % 3) * 7
        );
        const dimmed = hovered !== null && hovered !== i;
        return (
          <path
            key={`${e.byPr}-${e.ofPr}`}
            className={`churn-arc${hovered === i ? " hot" : ""}${dimmed ? " dim" : ""}`}
            d={`M ${x1} ${BASELINE} Q ${(x1 + x2) / 2} ${BASELINE - h} ${x2} ${BASELINE}`}
            strokeWidth={1.5 + 6.5 * (e.lines / maxShown)}
            tabIndex={0}
            aria-label={`${e.byAuthor} built upon ${e.lines} lines of ${e.ofAuthor}'s PR #${e.ofPr} via PR #${e.byPr}`}
            onMouseEnter={() => onHover(i)}
            onMouseLeave={() => onHover(null)}
            onFocus={() => onHover(i)}
            onBlur={() => onHover(null)}
          />
        );
      })}
      {authors.map((a, i) => {
        const x = xOf.get(a.login) ?? W / 2;
        // Dense modes: text labels only for the most-involved authors; every
        // node keeps its login via <title> and the arcs' accessible names.
        const labeled = authors.length <= 12 || i < 12;
        return (
          <g key={a.login}>
            <circle
              cx={x}
              cy={BASELINE}
              r={rOf.get(a.login) ?? 6}
              className="churn-node"
            >
              <title>{a.login}</title>
            </circle>
            {labeled && (
              <text x={x} y={LABEL_Y} textAnchor="middle" className="churn-node-label">
                {a.login}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function EdgeDetail({ edge }: { edge: Edge | undefined }) {
  if (edge === undefined) {
    return (
      <p className="churn-detail churn-detail-idle">
        Hover or focus an arc to see the pair&rsquo;s detail.
      </p>
    );
  }
  return (
    <p className="churn-detail">
      <strong>{edge.byAuthor}</strong> built upon{" "}
      <strong className="num">{fmtInt(edge.lines)}</strong> lines of{" "}
      <strong>{edge.ofAuthor}</strong>&rsquo;s{" "}
      <a href={prUrl(edge.ofPr)} target="_blank" rel="noopener noreferrer">
        PR #{edge.ofPr} <IconExternal />
      </a>{" "}
      via{" "}
      <a href={prUrl(edge.byPr)} target="_blank" rel="noopener noreferrer">
        PR #{edge.byPr} <IconExternal />
      </a>
    </p>
  );
}
