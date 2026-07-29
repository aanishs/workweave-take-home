/**
 * Repo pulse — deterministic repo-level trivia from the full corpus.
 * The repo is the character; no per-person stats, no streaks, ever.
 * Writes data/analysis/pulse.json; publish.ts embeds it (optional field).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { NormalizedPR } from "../web/src/lib/schemas.js";

const prs = z.array(NormalizedPR).parse(
  JSON.parse(readFileSync("data/normalized/prs.json", "utf8"))
);

/** Bot tallies: provenance.json when D has written it; else derived from the raw catalog. */
function botTallies(): { login: string; prCount: number }[] {
  if (existsSync("data/analysis/provenance.json")) {
    const prov = JSON.parse(readFileSync("data/analysis/provenance.json", "utf8")) as {
      exclusions?: { login: string; prCount: number }[];
    };
    if (Array.isArray(prov.exclusions)) return prov.exclusions;
  }
  const catalog = JSON.parse(readFileSync("data/raw/catalog.json", "utf8")) as {
    author?: { login?: string; type?: string; __typename?: string } | null;
  }[];
  const counts = new Map<string, number>();
  for (const p of catalog) {
    const t = p.author?.type ?? p.author?.__typename;
    if (t === "Bot" && p.author?.login) {
      counts.set(p.author.login, (counts.get(p.author.login) ?? 0) + 1);
    }
  }
  return [...counts.entries()].map(([login, prCount]) => ({ login, prCount }));
}
const prov = { exclusions: botTallies() };

const byDay = new Map<string, number>();
const byHour = new Map<number, number>();
for (const p of prs) {
  const d = p.mergedAt.slice(0, 10);
  byDay.set(d, (byDay.get(d) ?? 0) + 1);
  const h = new Date(p.mergedAt).getUTCHours();
  byHour.set(h, (byHour.get(h) ?? 0) + 1);
}
const days = [...byDay.entries()].sort((a, b) => b[1] - a[1]);
const busiestDay = days[0]!;
const quietestDay = days[days.length - 1]!;
const busiestHour = [...byHour.entries()].sort((a, b) => b[1] - a[1])[0]!;

const largest = [...prs].sort(
  (a, b) => b.additions + b.deletions - (a.additions + a.deletions)
)[0]!;

const hoursToMerge = prs
  .map((p) => (new Date(p.mergedAt).getTime() - new Date(p.createdAt).getTime()) / 3.6e6)
  .filter((h) => h >= 0)
  .sort((a, b) => a - b);
const median = hoursToMerge[Math.floor(hoursToMerge.length / 2)] ?? 0;

const longestOpen = [...prs].sort(
  (a, b) =>
    new Date(b.mergedAt).getTime() - new Date(b.createdAt).getTime() -
    (new Date(a.mergedAt).getTime() - new Date(a.createdAt).getTime())
)[0]!;
const longestDays = Math.round(
  (new Date(longestOpen.mergedAt).getTime() - new Date(longestOpen.createdAt).getTime()) / 8.64e7
);

const topBot = [...prov.exclusions].sort((a, b) => b.prCount - a.prCount)[0] ?? {
  login: "none",
  prCount: 0,
};

const pulse = {
  busiestDay: { date: busiestDay[0], merged: busiestDay[1] },
  quietestDay: { date: quietestDay[0], merged: quietestDay[1] },
  busiestHourUtc: { hour: busiestHour[0], merged: busiestHour[1] },
  largestPr: {
    number: largest.number,
    url: largest.url,
    additions: largest.additions,
    deletions: largest.deletions,
    title: largest.title.slice(0, 100),
  },
  medianHoursToMerge: Math.round(median * 10) / 10,
  longestOpenMerged: {
    number: longestOpen.number,
    url: longestOpen.url,
    days: longestDays,
    title: longestOpen.title.slice(0, 100),
  },
  topBot: { login: topBot.login, prsExcluded: topBot.prCount },
};

writeFileSync("data/analysis/pulse.json", JSON.stringify(pulse, null, 2));
console.log("PULSE:", JSON.stringify(pulse, null, 2));
