/**
 * Placeholder shell — the Frontend lane (Tab F) replaces this per runbook F1.
 * Contract: load /data/impact.snapshot.json, parse with ImpactSnapshot from
 * ./lib/schemas — NEVER trust raw JSON, NEVER call any network API.
 */
import { useEffect, useState } from "react";
import { ImpactSnapshot } from "./lib/schemas";

export function App() {
  const [status, setStatus] = useState<string>("loading snapshot…");

  useEffect(() => {
    fetch("/data/impact.snapshot.json")
      .then((r) => r.json())
      .then((raw: unknown) => {
        const snap = ImpactSnapshot.parse(raw);
        setStatus(
          `${snap.fixture ? "FIXTURE DATA — preview only. " : ""}Snapshot valid: ${snap.top5.length} contributors, window ${snap.window.cutoff} → ${snap.window.runStartedAt}. Tab F builds the real UI here (runbook F1).`
        );
      })
      .catch((e: unknown) => setStatus(`snapshot failed to parse: ${String(e)}`));
  }, []);

  return <main style={{ fontFamily: "system-ui", padding: 24 }}>{status}</main>;
}
