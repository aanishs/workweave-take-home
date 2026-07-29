/** Display formatting helpers — presentation only, never score arithmetic. */

const DATE_UTC = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

const DATETIME_UTC = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "UTC",
});

export function fmtDate(iso: string): string {
  return DATE_UTC.format(new Date(iso));
}

export function fmtDateTime(iso: string): string {
  return `${DATETIME_UTC.format(new Date(iso))} UTC`;
}

export function fmtInt(n: number): string {
  return n.toLocaleString("en-US");
}

export function fmtScore(n: number): string {
  return n.toFixed(2);
}

/** Compact line counts for chips: 879295 → "879k", 1200678 → "1.2M". */
export function fmtCompact(n: number): string {
  // 999,500+ promotes to the M scale so rounding never prints "1000k".
  if (n >= 999_500) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}k`;
  return String(n);
}

/** Iteration intensity is a ratio; null means n/a (zero net additions).
 *  Real outliers reach 646.33 — cap the display, exact value goes in title. */
export function fmtIterationIntensity(v: number | null): string {
  if (v === null) return "n/a";
  if (v > 50) return "50+";
  return v.toFixed(1);
}
