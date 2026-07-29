/**
 * One-page dashboard over the bundled snapshot (runbook F1).
 * Data contract: /data/impact.snapshot.json parsed with ImpactSnapshot —
 * never trusted raw, never any other network call.
 */
import { useEffect, useMemo, useState } from "react";
import type { ImpactSnapshot } from "./lib/schemas";
import { loadSnapshot } from "./lib/loadSnapshot";
import { Header } from "./components/Header";
import { Rail } from "./components/Rail";
import { EvidencePanel } from "./components/EvidencePanel";
import { MethodologyDrawer } from "./components/MethodologyDrawer";
import "./styles.css";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; snapshot: ImpactSnapshot };

export function App() {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [selectedLogin, setSelectedLogin] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadSnapshot()
      .then((snapshot) => {
        if (!cancelled) setState({ status: "ready", snapshot });
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setState({
            status: "error",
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
    return <div className="load-state">Loading snapshot…</div>;
  }
  if (state.status === "error") {
    return (
      <div className="load-state">
        <div className="load-error" role="alert">
          Snapshot failed to load or validate — nothing is rendered from unvalidated
          data.{"\n\n"}
          {state.message}
        </div>
      </div>
    );
  }

  const { snapshot } = state;
  const selected =
    byRank.find((c) => c.login === selectedLogin) ?? byRank[0];
  if (selected === undefined) {
    return (
      <div className="load-state">
        <div className="load-error" role="alert">
          Snapshot contains no contributors.
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      {snapshot.fixture && (
        <div className="fixture-banner" role="alert">
          ⚠ FIXTURE DATA — fabricated contributors for preview only. Not real analysis
          output.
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
      {drawerOpen && (
        <MethodologyDrawer snapshot={snapshot} onClose={() => setDrawerOpen(false)} />
      )}
    </div>
  );
}
