/** Contract tests: Tab D's actual on-disk shapes must canonicalize correctly. */
import { describe, expect, it } from "vitest";
import { ShortlistFile, TriageFile } from "./pipeline-schemas.js";

describe("TriageFile (bare array → canonical)", () => {
  it("wraps a bare array into {results}", () => {
    const parsed = TriageFile.parse([
      { prNumber: 45696, significance: 3, reason: "dev env overhaul" },
    ]);
    expect(parsed.results).toHaveLength(1);
    expect(parsed.results[0]!.significance).toBe(3);
  });
});

describe("ShortlistFile (D field names → canonical)", () => {
  it("maps shortlist/score/c5/c4/c3/topPrs to candidates/provisionalScore/count*", () => {
    const parsed = ShortlistFile.parse({
      fallback: false,
      shortlist: [
        {
          login: "webjunkie",
          association: "CONTRIBUTOR",
          score: 8.75,
          c5: 3,
          c4: 33,
          c3: 79,
          topPrs: [
            { prNumber: 52408, significance: 5 },
            { prNumber: 68872, significance: 5 },
            { prNumber: 70407, significance: 5 },
          ],
        },
        { login: "b", association: "MEMBER", score: 8, c5: 1, c4: 5, c3: 15, topPrs: [{ prNumber: 2, significance: 5 }] },
        { login: "c", association: "MEMBER", score: 8, c5: 1, c4: 5, c3: 14, topPrs: [{ prNumber: 3, significance: 5 }] },
        { login: "d", association: "MEMBER", score: 8, c5: 1, c4: 5, c3: 13, topPrs: [{ prNumber: 4, significance: 5 }] },
        { login: "e", association: "MEMBER", score: 8, c5: 1, c4: 5, c3: 12, topPrs: [{ prNumber: 5, significance: 5 }] },
      ],
      nearMisses: [
        { login: "rorylshanks", prNumber: 63448, significance: 5, reason: "storage cut" },
      ],
    });
    const c = parsed.candidates[0]!;
    expect(c.provisionalScore).toBe(8.75);
    expect(c.count5).toBe(3);
    expect(c.topPrNumbers).toEqual([52408, 68872, 70407]);
    expect(parsed.nearMisses[0]!.login).toBe("rorylshanks");
  });

  it("parses the REAL on-disk shortlist.json", async () => {
    const { readFileSync, existsSync } = await import("node:fs");
    if (!existsSync("data/analysis/shortlist.json")) return; // pre-D2 environments
    const parsed = ShortlistFile.parse(
      JSON.parse(readFileSync("data/analysis/shortlist.json", "utf8"))
    );
    expect(parsed.candidates.length).toBeGreaterThanOrEqual(10);
  });
});
