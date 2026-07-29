/**
 * The single data ingress of the app: the bundled same-origin snapshot,
 * schema-parsed before anything trusts it. No other network call exists,
 * and failure never retries against GitHub (DESIGN.md §7, §10).
 */
import { ImpactSnapshot } from "./schemas";

/** Which stage failed — the error state names it (DESIGN.md state contract). */
export type SnapshotFailureKind = "unreachable" | "invalid";

export class SnapshotError extends Error {
  constructor(
    public readonly kind: SnapshotFailureKind,
    message: string
  ) {
    super(message);
    this.name = "SnapshotError";
  }
}

export async function loadSnapshot(): Promise<ImpactSnapshot> {
  let raw: unknown;
  try {
    const res = await fetch("/data/impact.snapshot.json");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    raw = await res.json();
  } catch (e) {
    throw new SnapshotError(
      "unreachable",
      e instanceof Error ? e.message : String(e)
    );
  }
  const parsed = ImpactSnapshot.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .slice(0, 3)
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("\n");
    throw new SnapshotError("invalid", issues);
  }
  return parsed.data;
}
