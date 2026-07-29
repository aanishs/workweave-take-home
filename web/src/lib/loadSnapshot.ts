/**
 * The single data ingress of the app: the bundled same-origin snapshot,
 * schema-parsed before anything trusts it. No other network call exists.
 */
import { ImpactSnapshot } from "./schemas";

export async function loadSnapshot(): Promise<ImpactSnapshot> {
  const res = await fetch("/data/impact.snapshot.json");
  if (!res.ok) {
    throw new Error(`snapshot fetch failed: HTTP ${res.status}`);
  }
  const raw: unknown = await res.json();
  return ImpactSnapshot.parse(raw);
}
