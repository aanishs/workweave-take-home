/** Schema round-trip: the published fixture must parse, serialize, and re-parse identically. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ImpactSnapshot } from "../web/src/lib/schemas.js";

describe("snapshot schema round-trip", () => {
  it("fixture parses, round-trips, and is marked as fixture", () => {
    const raw: unknown = JSON.parse(
      readFileSync("data/published/impact.snapshot.json", "utf8")
    );
    const parsed = ImpactSnapshot.parse(raw);
    expect(parsed.fixture).toBe(true);
    expect(parsed.top5).toHaveLength(5);
    // round-trip: serialize -> reparse -> deep-equal
    const reparsed = ImpactSnapshot.parse(JSON.parse(JSON.stringify(parsed)));
    expect(reparsed).toEqual(parsed);
  });

  it("rejects a snapshot with a non-github evidence URL", () => {
    const raw: unknown = JSON.parse(
      readFileSync("data/published/impact.snapshot.json", "utf8")
    );
    const tampered = structuredClone(raw) as {
      top5: { contributions: { deepRating: { consequence: { evidenceUrl: string } } }[] }[];
    };
    tampered.top5[0]!.contributions[0]!.deepRating.consequence.evidenceUrl =
      "https://evil.example.com/pull/1";
    expect(() => ImpactSnapshot.parse(tampered)).toThrow();
  });
});
