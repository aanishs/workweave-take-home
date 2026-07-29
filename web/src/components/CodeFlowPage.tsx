import { useEffect, useMemo, useState } from "react";
import { ResponsiveChord } from "@nivo/chord";
import type { ImpactSnapshot } from "../lib/schemas";
import { fmtInt } from "../lib/format";
import { IconChevron, IconExternal, IconWarning } from "./icons";

type ChurnGraph = NonNullable<ImpactSnapshot["churnGraph"]>;
type Edge = ChurnGraph["topEdges"][number];

const prUrl = (n: number) => `https://github.com/PostHog/posthog/pull/${n}`;

/** Brand-token palette handed to the chord arcs. */
const ARC_COLORS = ["#ea5f3e", "#54251f", "#3f6428", "#7e746d", "#d8532f", "#b1d68c"];

const CHORD_THEME = {
  text: {
    fontSize: 12,
    fill: "#54251f",
    fontFamily: "inherit",
  },
  tooltip: {
    container: {
      background: "#ffffff",
      color: "#2a2a2a",
      fontSize: 12,
      borderRadius: 8,
      boxShadow: "0 6px 20px rgba(84, 37, 31, 0.15)",
      padding: "6px 10px",
    },
  },
};

interface CodeFlowPageProps {
  graph: ChurnGraph;
  fixture: boolean;
}

/**
 * Code flow as its own page (hash route #code-flow), fully severed from the
 * ranking. Neutral vocabulary only (superseded / built upon / evolved) — this
 * is uninterpreted git-blame data about real people and feeds no score.
 */
export function CodeFlowPage({ graph, fixture }: CodeFlowPageProps) {
  /** null = the all-authors chord overview. */
  const [subject, setSubject] = useState<string | null>(null);
  // The chord matrix is SYMMETRIC (total lines flowing between a pair) so an
  // author's arc reflects total involvement — d3-chord sizes arcs by row sums,
  // and a purely built-upon author would otherwise collapse to a sliver.
  // Direction lives in `directed` and is phrased in the tooltip.
  const { authors, matrix, edges, directed } = useMemo(() => {
    // Defensive even where the schema already guarantees it: cross-author
    // only, positive safe integers, exact (byPr, ofPr) duplicates aggregated.
    const byPair = new Map<string, ChurnGraph["topEdges"][number]>();
    for (const e of graph.topEdges) {
      if (!Number.isSafeInteger(e.lines) || e.lines <= 0) continue;
      if (e.byAuthor === e.ofAuthor) continue;
      const k = `${e.byPr}->${e.ofPr}`;
      const prev = byPair.get(k);
      byPair.set(k, prev ? { ...prev, lines: prev.lines + e.lines } : e);
    }
    const clean = [...byPair.values()];
    const authorSet = new Set<string>();
    const directed = new Map<string, number>();
    for (const e of clean) {
      authorSet.add(e.byAuthor);
      authorSet.add(e.ofAuthor);
      const k = `${e.byAuthor}→${e.ofAuthor}`;
      directed.set(k, (directed.get(k) ?? 0) + e.lines);
    }
    const authors = [...authorSet].sort();
    const idx = new Map(authors.map((a, i) => [a, i]));
    const matrix = authors.map(() => authors.map(() => 0));
    for (const e of clean) {
      const r = idx.get(e.byAuthor);
      const c = idx.get(e.ofAuthor);
      if (r !== undefined && c !== undefined && r !== c) {
        matrix[r]![c] = (matrix[r]![c] ?? 0) + e.lines;
        matrix[c]![r] = (matrix[c]![r] ?? 0) + e.lines;
      }
    }
    const edges = clean.sort((a, b) => b.lines - a.lines);
    return { authors, matrix, edges, directed };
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
          <div
            className="flow-chord"
            role="img"
            aria-label={`Chord diagram of cross-author code flow between ${authors.length} authors. Ribbon width is the combined two-way volume for a pair; each direction is listed under Top flows.`}
          >
            <ResponsiveChord
              data={matrix}
              keys={authors}
              margin={{ top: 40, right: 70, bottom: 40, left: 70 }}
              valueFormat=".0f"
              padAngle={0.04}
              innerRadiusRatio={0.9}
              inactiveArcOpacity={0.3}
              activeRibbonOpacity={0.85}
              inactiveRibbonOpacity={0.12}
              colors={ARC_COLORS}
              labelOffset={14}
              labelTextColor="#54251f"
              theme={CHORD_THEME}
              ribbonTooltip={({ ribbon }) => {
                const a = String(ribbon.source.id);
                const b = String(ribbon.target.id);
                const ab = directed.get(`${a}→${b}`) ?? 0;
                const ba = directed.get(`${b}→${a}`) ?? 0;
                return (
                  <div className="flow-tooltip">
                    {ab > 0 && (
                      <div>
                        <strong>{a}</strong> built upon <strong>{fmtInt(ab)}</strong>{" "}
                        lines of <strong>{b}</strong>
                      </div>
                    )}
                    {ba > 0 && (
                      <div>
                        <strong>{b}</strong> built upon <strong>{fmtInt(ba)}</strong>{" "}
                        lines of <strong>{a}</strong>
                      </div>
                    )}
                  </div>
                );
              }}
              arcTooltip={({ arc }) => (
                <div className="flow-tooltip">
                  <strong>{arc.id}</strong> — {fmtInt(arc.value)} lines flowed
                  to or from their PRs
                </div>
              )}
            />
          </div>
          <div className="flow-list">
            <h2 className="section-label">Top flows</h2>
            <p className="flow-footnote">
              Ribbon width shows a pair&rsquo;s combined two-way volume; each
              direction is spelled out below and in the tooltips.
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

interface SubjectBarProps {
  authors: string[];
  subject: string | null;
  onSelect: (s: string | null) => void;
}

/** One subject at a time; ‹ › cycles through All + every author. */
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
                <a
                  href={prUrl(r.ofPr)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  PR #{r.ofPr} <IconExternal />
                </a>{" "}
                via{" "}
                <a
                  href={prUrl(r.byPr)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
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
