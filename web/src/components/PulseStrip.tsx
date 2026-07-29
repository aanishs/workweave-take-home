import type { ReactNode } from "react";
import type { ImpactSnapshot } from "../lib/schemas";
import { fmtDate, fmtInt } from "../lib/format";

type Pulse = NonNullable<ImpactSnapshot["pulse"]>;

interface PulseStripProps {
  pulse: Pulse;
}

function Sep() {
  return (
    <span className="pulse-sep" aria-hidden="true">
      ·
    </span>
  );
}

/** In the aria-hidden ticker duplicate, links degrade to plain text. */
function Ref({
  href,
  title,
  hidden,
  children,
}: {
  href: string;
  title: string;
  hidden: boolean;
  children: ReactNode;
}) {
  if (hidden) return <span>{children}</span>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" title={title}>
      {children}
    </a>
  );
}

function PulseItems({ pulse: p, hidden }: { pulse: Pulse; hidden: boolean }) {
  return (
    <>
      <span>
        busiest day {fmtDate(p.busiestDay.date)} ({fmtInt(p.busiestDay.merged)}{" "}
        merged)
      </span>
      <Sep />
      <span>
        quietest {fmtDate(p.quietestDay.date)} ({fmtInt(p.quietestDay.merged)})
      </span>
      <Sep />
      <span>
        peak hour {p.busiestHourUtc.hour}:00 UTC ({fmtInt(p.busiestHourUtc.merged)})
      </span>
      <Sep />
      <span>
        largest PR{" "}
        <Ref href={p.largestPr.url} title={p.largestPr.title} hidden={hidden}>
          #{p.largestPr.number}
        </Ref>{" "}
        (+{fmtInt(p.largestPr.additions)}/−{fmtInt(p.largestPr.deletions)})
      </span>
      <Sep />
      <span>{p.medianHoursToMerge} h median to merge</span>
      <Sep />
      <span>
        longest-open merged{" "}
        <Ref
          href={p.longestOpenMerged.url}
          title={p.longestOpenMerged.title}
          hidden={hidden}
        >
          #{p.longestOpenMerged.number}
        </Ref>{" "}
        ({fmtInt(p.longestOpenMerged.days)} days)
      </span>
      <Sep />
      <span>
        top excluded bot {p.topBot.login} ({fmtInt(p.topBot.prsExcluded)} PRs)
      </span>
      <Sep />
    </>
  );
}

/**
 * Repo-level trivia footer. The repo is the character — no per-person stats
 * here, ever. Rendered only when the snapshot carries a pulse.
 *
 * Presents as a slow ticker: the track holds two copies and translates -50%
 * for a seamless loop, pausing on hover. Under prefers-reduced-motion the
 * duplicate is hidden and the row is a static, ellipsized line.
 */
export function PulseStrip({ pulse }: PulseStripProps) {
  return (
    <footer className="pulse" aria-label="Repo pulse">
      <span className="pulse-label">Repo pulse</span>
      <div className="pulse-viewport">
        <div className="pulse-track">
          <span className="pulse-copy">
            <PulseItems pulse={pulse} hidden={false} />
          </span>
          <span className="pulse-copy pulse-dup" aria-hidden="true">
            <PulseItems pulse={pulse} hidden={true} />
          </span>
        </div>
      </div>
    </footer>
  );
}
