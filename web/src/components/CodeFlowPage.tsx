import { useEffect, useMemo, useRef, useState } from "react";
import ForceGraph2D, { type ForceGraphMethods, type NodeObject, type LinkObject } from "react-force-graph-2d";
import type { ImpactSnapshot } from "../lib/schemas";
import { fmtInt } from "../lib/format";
import { IconChevron, IconExternal, IconWarning } from "./icons";

type ChurnGraph = NonNullable<ImpactSnapshot["churnGraph"]>;
type Edge = ChurnGraph["topEdges"][number];

const prUrl = (n: number) => `https://github.com/PostHog/posthog/pull/${n}`;

/** Above this many authors the pill row becomes a dropdown — the selector
 *  itself must scale with the corpus. */
const PILL_LIMIT = 12;

interface CodeFlowPageProps {
  graph: ChurnGraph;
  fixture: boolean;
}

/**
 * Code flow as its own page (hash route #code-flow), fully severed from the
 * ranking. Neutral vocabulary only (superseded / built upon / evolved) — this
 * is uninterpreted git-blame data about real people and feeds no score.
 *
 * Scale design: a canvas force graph (nodes = authors, directed edges =
 * supersession flows) as the overview; clicking a node — or the selector —
 * focuses one subject at a time in a two-column detail view.
 */
export function CodeFlowPage({ graph, fixture }: CodeFlowPageProps) {
  /** null = the all-authors graph overview. */
  const [subject, setSubject] = useState<string | null>(null);

  const { authors, edges } = useMemo(() => {
    // Defensive even where the schema already guarantees it: cross-author
    // only, positive safe integers, exact (byPr, ofPr) duplicates aggregated.
    const byPair = new Map<string, Edge>();
    for (const e of graph.topEdges) {
      if (!Number.isSafeInteger(e.lines) || e.lines <= 0) continue;
      if (e.byAuthor === e.ofAuthor) continue;
      const k = `${e.byPr}->${e.ofPr}`;
      const prev = byPair.get(k);
      byPair.set(k, prev ? { ...prev, lines: prev.lines + e.lines } : e);
    }
    const edges = [...byPair.values()].sort((a, b) => b.lines - a.lines);
    const authorSet = new Set<string>();
    for (const e of edges) {
      authorSet.add(e.byAuthor);
      authorSet.add(e.ofAuthor);
    }
    return { authors: [...authorSet].sort(), edges };
  }, [graph]);

  // A subject that fell out of the filtered author set degrades to overview,
  // and the stale state is cleared so it cannot resurrect on a later graph.
  const activeSubject =
    subject !== null && authors.includes(subject) ? subject : null;
  useEffect(() => {
    if (subject !== null && !authors.includes(subject)) setSubject(null);
  }, [subject, authors]);

  return (
    <div className="flow-page">
      {fixture && (
        <div className="fixture-banner" role="alert">
          <IconWarning />
          <span>
            Fixture data — fabricated contributors for preview only, not real
            analysis output
          </span>
        </div>
      )}
      <div className="flow-head">
        <a className="flow-back" href="#">
          <span className="flow-back-chevron">
            <IconChevron />
          </span>
          Back to ranking
        </a>
        <div>
          <h1>Code flow</h1>
          <p className="framing">
            How the window&rsquo;s code evolved — supersession only, not part of
            any score
          </p>
        </div>
      </div>

      <p className="flow-disclaimer">
        <strong>
          Descriptive only — never a measure of contributor quality and never an
          input to the ranking.
        </strong>{" "}
        {graph.disclaimer}
      </p>

      <div className="flow-self">
        <span className="flow-self-num num">{fmtInt(graph.selfIterationLines)}</span>{" "}
        lines superseded by their own authors — healthy iteration. The views
        below show only cross-author flows.
      </div>

      {edges.length > 0 && (
        <SubjectBar
          authors={authors}
          subject={activeSubject}
          onSelect={setSubject}
        />
      )}

      {edges.length === 0 ? (
        <p className="flow-empty">
          No cross-author supersession edges were measured in this window.
        </p>
      ) : activeSubject !== null ? (
        <SubjectView subject={activeSubject} edges={edges} />
      ) : (
        <div className="flow-grid">
          <FlowGraph edges={edges} onSelect={setSubject} />
          <div className="flow-list">
            <h2 className="section-label">Top flows</h2>
            <p className="flow-footnote">
              Arrows point from the author who built upon code to the author
              whose code was superseded; node size and edge width scale with
              lines. Drag to pan, scroll to zoom, click a node to focus that
              author. The largest flows are listed below; the complete edge set
              is available to assistive technology.
            </p>
            <ol>
              {edges.slice(0, 8).map((e) => (
                <li key={`${e.byPr}-${e.ofPr}`}>
                  <strong>{e.byAuthor}</strong> built upon{" "}
                  <span className="num">{fmtInt(e.lines)}</span> lines of{" "}
                  <strong>{e.ofAuthor}</strong>&rsquo;s{" "}
                  <a href={prUrl(e.ofPr)} target="_blank" rel="noopener noreferrer">
                    PR #{e.ofPr} <IconExternal />
                  </a>{" "}
                  via{" "}
                  <a href={prUrl(e.byPr)} target="_blank" rel="noopener noreferrer">
                    PR #{e.byPr} <IconExternal />
                  </a>
                </li>
              ))}
            </ol>
            <p className="flow-footnote">
              Showing the top {Math.min(8, edges.length)} of{" "}
              {fmtInt(graph.totalEdges)} measured supersession edges (the
              snapshot ships the top {graph.topEdges.length} by lines).
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- force graph overview ---------- */

interface GraphNode {
  id: string;
  involvement: number;
  x?: number;
  y?: number;
}

interface GraphLink {
  source: string | GraphNode;
  target: string | GraphNode;
  lines: number;
}

function endpointId(v: string | GraphNode): string {
  return typeof v === "string" ? v : v.id;
}

function FlowGraph({
  edges,
  onSelect,
}: {
  edges: Edge[];
  onSelect: (login: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const fgRef = useRef<
    ForceGraphMethods<NodeObject<GraphNode>, LinkObject<GraphNode, GraphLink>> | undefined
  >(undefined);
  const didFit = useRef(false);
  const mounted = useRef(false);
  const [width, setWidth] = useState(560);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w !== undefined && w > 0) setWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const { data, maxInv, maxLines } = useMemo(() => {
    const inv = new Map<string, number>();
    const linkAgg = new Map<string, GraphLink>();
    for (const e of edges) {
      inv.set(e.byAuthor, (inv.get(e.byAuthor) ?? 0) + e.lines);
      inv.set(e.ofAuthor, (inv.get(e.ofAuthor) ?? 0) + e.lines);
      const k = `${e.byAuthor}→${e.ofAuthor}`;
      const prev = linkAgg.get(k);
      if (prev) {
        prev.lines += e.lines;
      } else {
        linkAgg.set(k, { source: e.byAuthor, target: e.ofAuthor, lines: e.lines });
      }
    }
    const nodes: GraphNode[] = [...inv.entries()].map(([id, involvement]) => ({
      id,
      involvement,
    }));
    const links = [...linkAgg.values()];
    return {
      data: { nodes, links },
      maxInv: Math.max(1, ...nodes.map((n) => n.involvement)),
      maxLines: Math.max(1, ...links.map((l) => l.lines)),
    };
  }, [edges]);

  // At scale, only the most-involved nodes carry always-on labels; the rest
  // label on zoom, and every author stays in tooltips + the accessible list.
  const alwaysLabeled = useMemo(
    () =>
      new Set(
        [...data.nodes]
          .sort((a, b) => b.involvement - a.involvement)
          .slice(0, 8)
          .map((n) => n.id)
      ),
    [data]
  );

  // Re-fit after container resizes or the data changes (skip initial mount —
  // the engine-stop handler does the first fit).
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    const t = setTimeout(() => fgRef.current?.zoomToFit(0, 60), 400);
    return () => clearTimeout(t);
  }, [width, data]);

  return (
    <div className="flow-graph">
      {/* The canvas is decorative for AT; the selector + these lists are the
          canonical, complete representation. */}
      <div ref={containerRef} className="flow-graph-canvas" aria-hidden="true">
        <ForceGraph2D
        ref={fgRef}
        width={width}
        height={430}
        graphData={data}
        onEngineStop={() => {
          if (!didFit.current) {
            didFit.current = true;
            fgRef.current?.zoomToFit(reducedMotion ? 0 : 400, 60);
          }
        }}
        nodeId="id"
        nodeVal={(n: GraphNode) => 2 + 10 * (n.involvement / maxInv)}
        nodeLabel={(n: GraphNode) =>
          `${n.id} — ${fmtInt(n.involvement)} lines flowed to or from their PRs`
        }
        linkLabel={(l: GraphLink) =>
          `${endpointId(l.source)} built upon ${fmtInt(l.lines)} lines of ${endpointId(l.target)}`
        }
        linkWidth={(l: GraphLink) => 1 + 5 * (l.lines / maxLines)}
        linkColor={() => "rgba(234, 95, 62, 0.45)"}
        linkDirectionalArrowLength={5}
        linkDirectionalArrowRelPos={0.82}
        linkDirectionalArrowColor={() => "rgba(216, 83, 47, 0.9)"}
        cooldownTicks={reducedMotion ? 0 : 200}
        warmupTicks={reducedMotion ? 150 : 0}
        onNodeClick={(n: GraphNode) => onSelect(n.id)}
        nodeCanvasObject={(n: GraphNode, ctx, scale) => {
          if (n.x === undefined || n.y === undefined) return;
          const r = 4 + 8 * Math.sqrt(n.involvement / maxInv);
          ctx.beginPath();
          ctx.arc(n.x, n.y, r, 0, 2 * Math.PI);
          ctx.fillStyle = "#ea5f3e";
          ctx.fill();
          ctx.lineWidth = 1 / scale;
          ctx.strokeStyle = "#d8532f";
          ctx.stroke();
          // Labels stay legible: top-involvement nodes always, the rest only
          // once zoomed in; long logins truncate (full name in tooltip/list).
          if (alwaysLabeled.has(n.id) || scale > 1.6) {
            const label = n.id.length > 16 ? `${n.id.slice(0, 15)}…` : n.id;
            const fontSize = Math.min(12, Math.max(10 / scale, 3.5));
            ctx.font = `600 ${fontSize}px Inter, system-ui, sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "top";
            ctx.fillStyle = "#54251f";
            ctx.fillText(label, n.x, n.y + r + 2 / scale);
          }
        }}
        nodePointerAreaPaint={(n: GraphNode, color, ctx) => {
          if (n.x === undefined || n.y === undefined) return;
          const r = 4 + 8 * Math.sqrt(n.involvement / maxInv);
          ctx.beginPath();
          ctx.arc(n.x, n.y, r + 4, 0, 2 * Math.PI);
          ctx.fillStyle = color;
          ctx.fill();
        }}
        />
      </div>
      {/* Complete accessible edge set — exact values, no hover required. */}
      <ul className="visually-hidden">
        {data.links.map((l) => (
          <li key={`${endpointId(l.source)}→${endpointId(l.target)}`}>
            {endpointId(l.source)} built upon {fmtInt(l.lines)} lines of{" "}
            {endpointId(l.target)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- subject selection ---------- */

interface SubjectBarProps {
  authors: string[];
  subject: string | null;
  onSelect: (s: string | null) => void;
}

/** One subject at a time; ‹ › cycles through All + every author. Past
 *  PILL_LIMIT authors the pill row becomes a dropdown. */
function SubjectBar({ authors, subject, onSelect }: SubjectBarProps) {
  const order: Array<string | null> = [null, ...authors];
  const cycle = (dir: 1 | -1) => {
    const i = order.findIndex((v) => v === subject);
    onSelect(order[(i + dir + order.length) % order.length] ?? null);
  };
  return (
    <div className="subject-bar">
      <span className="visually-hidden" role="status" aria-live="polite">
        {subject === null ? "Showing all authors" : `Focused on ${subject}`}
      </span>
      <button
        type="button"
        className="subject-cycle"
        aria-label="Previous view"
        onClick={() => cycle(-1)}
      >
        <span className="subject-cycle-prev">
          <IconChevron />
        </span>
      </button>
      {authors.length > PILL_LIMIT ? (
        <label className="subject-select">
          Focus author
          <select
            value={subject ?? ""}
            onChange={(e) => onSelect(e.target.value === "" ? null : e.target.value)}
          >
            <option value="">All authors ({authors.length})</option>
            {authors.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <div className="subject-pills" role="group" aria-label="Focus on one author">
          <button
            type="button"
            className="subject-pill"
            aria-pressed={subject === null}
            onClick={() => onSelect(null)}
          >
            All authors
          </button>
          {authors.map((a) => (
            <button
              key={a}
              type="button"
              className="subject-pill"
              aria-pressed={subject === a}
              onClick={() => onSelect(a)}
            >
              {a}
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        className="subject-cycle"
        aria-label="Next view"
        onClick={() => cycle(1)}
      >
        <IconChevron />
      </button>
    </div>
  );
}

/* ---------- subject detail ---------- */

interface FlowRow {
  other: string;
  lines: number;
  ofPr: number;
  byPr: number;
}

/** The focused view: one subject, their two flow directions side by side. */
function SubjectView({ subject, edges }: { subject: string; edges: Edge[] }) {
  const built: FlowRow[] = edges
    .filter((e) => e.byAuthor === subject)
    .map((e) => ({ other: e.ofAuthor, lines: e.lines, ofPr: e.ofPr, byPr: e.byPr }));
  const builtUpon: FlowRow[] = edges
    .filter((e) => e.ofAuthor === subject)
    .map((e) => ({ other: e.byAuthor, lines: e.lines, ofPr: e.ofPr, byPr: e.byPr }));
  const max = Math.max(
    1,
    ...built.map((r) => r.lines),
    ...builtUpon.map((r) => r.lines)
  );
  return (
    <div className="subject-view">
      <FlowColumn
        title={`${subject} built upon`}
        emptyText={`${subject} did not supersede other authors' window code (within the shipped edges).`}
        rows={built}
        max={max}
      />
      <FlowColumn
        title={`Built upon ${subject}'s code`}
        emptyText={`No shipped edge supersedes ${subject}'s window code.`}
        rows={builtUpon}
        max={max}
      />
    </div>
  );
}

function FlowColumn({
  title,
  emptyText,
  rows,
  max,
}: {
  title: string;
  emptyText: string;
  rows: FlowRow[];
  max: number;
}) {
  return (
    <div className="subject-col">
      <h2 className="section-label">{title}</h2>
      {rows.length === 0 ? (
        <p className="subject-empty">{emptyText}</p>
      ) : (
        <ul className="subject-rows">
          {rows.map((r) => (
            <li key={`${r.other}-${r.byPr}-${r.ofPr}`}>
              <div className="subject-row-top">
                <strong>{r.other}</strong>
                <span className="num">{fmtInt(r.lines)} lines</span>
              </div>
              <div className="subject-bar-track">
                <div
                  className="subject-bar-fill"
                  style={{ width: `${Math.min(100, (r.lines / max) * 100)}%` }}
                />
              </div>
              <div className="subject-row-links">
                superseded code in{" "}
                <a href={prUrl(r.ofPr)} target="_blank" rel="noopener noreferrer">
                  PR #{r.ofPr} <IconExternal />
                </a>{" "}
                via{" "}
                <a href={prUrl(r.byPr)} target="_blank" rel="noopener noreferrer">
                  PR #{r.byPr} <IconExternal />
                </a>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
