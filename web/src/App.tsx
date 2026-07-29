/**
 * One-page dashboard over the bundled snapshot (runbook F1).
 * Data contract: /data/impact.snapshot.json parsed with ImpactSnapshot —
 * never trusted raw, never any other network call.
 */
import { useEffect, useMemo, useState } from "react";
import type { ImpactSnapshot } from "./lib/schemas";
import { loadSnapshot, SnapshotError } from "./lib/loadSnapshot";
import { Header } from "./components/Header";
import { Rail } from "./components/Rail";
import { EvidencePanel } from "./components/EvidencePanel";
import { CodeFlowPage } from "./components/CodeFlowPage";
import { MethodologyDrawer } from "./components/MethodologyDrawer";
import { PulseStrip } from "./components/PulseStrip";
import { IconChevron, IconWarning } from "./components/icons";
import "./styles.css";

type LoadState =
  | { status: "loading" }
  | { status: "error"; kind: "unreachable" | "invalid"; message: string }
  | { status: "ready"; snapshot: ImpactSnapshot };

export function App() {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [selectedLogin, setSelectedLogin] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [route, setRoute] = useState(() => window.location.hash);

  useEffect(() => {
    const onHash = () => setRoute(window.location.hash);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadSnapshot()
      .then((snapshot) => {
        if (!cancelled) setState({ status: "ready", snapshot });
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        if (e instanceof SnapshotError) {
          setState({ status: "error", kind: e.kind, message: e.message });
        } else {
          setState({
            status: "error",
            kind: "unreachable",
            message: e instanceof Error ? e.message : String(e),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const byRank = useMemo(
    () =>
      state.status === "ready"
        ? [...state.snapshot.top5].sort(
            (a, b) => a.rank - b.rank || a.login.localeCompare(b.login)
          )
        : [],
    [state]
  );

  if (state.status === "loading") {
    return <AppSkeleton />;
  }
  if (state.status === "error") {
    return <LoadFailure kind={state.kind} message={state.message} />;
  }

  const { snapshot } = state;

  // Normalize hash variants like #code-flow/ or #code-flow?x=1.
  const routePath = route.split(/[/?]/)[0];
  if (routePath === "#code-flow" && snapshot.churnGraph !== undefined) {
    return <CodeFlowPage graph={snapshot.churnGraph} fixture={snapshot.fixture} />;
  }

  const selected = byRank.find((c) => c.login === selectedLogin) ?? byRank[0];
  if (selected === undefined) {
    return (
      <LoadFailure
        kind="invalid"
        message="The snapshot validated but contains no contributors to rank."
      />
    );
  }

  return (
    <div className="app">
      {snapshot.fixture && (
        <div className="fixture-banner" role="alert">
          <IconWarning />
          <span>
            Fixture data — fabricated contributors for preview only, not real
            analysis output
          </span>
        </div>
      )}
      <Header snapshot={snapshot} onOpenMethodology={() => setDrawerOpen(true)} />
      <div className="main">
        <Rail
          contributors={byRank}
          selectedLogin={selected.login}
          onSelect={setSelectedLogin}
        />
        <EvidencePanel key={selected.login} contributor={selected} />
      </div>
      {snapshot.churnGraph !== undefined && (
        <a className="flow-link" href="#code-flow">
          <span className="flow-link-title">
            Code flow — how the window&rsquo;s code evolved
          </span>
          <span className="flow-link-hint">
            supersession map · not part of any score
          </span>
          <span className="flow-link-chevron">
            <IconChevron />
          </span>
        </a>
      )}
      {snapshot.pulse !== undefined && <PulseStrip pulse={snapshot.pulse} />}
      {drawerOpen && (
        <MethodologyDrawer snapshot={snapshot} onClose={() => setDrawerOpen(false)} />
      )}
    </div>
  );
}

/** Layout-matched skeleton: the frame stays stable while the snapshot loads. */
function AppSkeleton() {
  return (
    <div className="app" aria-busy="true" aria-label="Loading snapshot">
      <div className="header">
        <div className="header-title">
          <div className="skel" style={{ width: 260, height: 24 }} />
          <div className="skel" style={{ width: 200, height: 13, marginTop: 8 }} />
        </div>
        <div className="header-meta" />
        <div className="skel" style={{ width: 110, height: 36, borderRadius: 12 }} />
      </div>
      <div className="main">
        <div className="rail" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="skel" style={{ height: 54 }} />
          ))}
        </div>
        <div className="panel" aria-hidden="true">
          <div className="skel" style={{ width: 240, height: 24 }} />
          <div className="skel" style={{ width: "60%", height: 16 }} />
          <div className="skel" style={{ width: 340, height: 48 }} />
          <div className="skel" style={{ height: 220, marginTop: 8 }} />
          <div className="skel" style={{ height: 40 }} />
          <div className="skel" style={{ height: 40 }} />
        </div>
      </div>
    </div>
  );
}

function LoadFailure({
  kind,
  message,
}: {
  kind: "unreachable" | "invalid";
  message: string;
}) {
  return (
    <div className="load-state">
      <div className="load-error" role="alert">
        <h1>
          {kind === "unreachable"
            ? "The snapshot could not be loaded"
            : "The snapshot failed validation"}
        </h1>
        <p>
          {kind === "unreachable"
            ? "The bundled data file did not load. Nothing is rendered from unvalidated data, and the dashboard never falls back to live GitHub calls."
            : "The bundled data file loaded but did not match the published schema, so none of it is trusted or rendered."}
        </p>
        <pre>{message}</pre>
        <button type="button" className="btn-secondary" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    </div>
  );
}
