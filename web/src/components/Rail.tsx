import type { ContributorPortfolio } from "../lib/schemas";
import { fmtScore } from "../lib/format";
import { IconChevron } from "./icons";

interface RailProps {
  contributors: ContributorPortfolio[];
  selectedLogin: string;
  onSelect: (login: string) => void;
}

export function Rail({ contributors, selectedLogin, onSelect }: RailProps) {
  return (
    <nav className="rail" aria-label="Top 5 contributors">
      <h2 className="rail-heading">Top 5 by portfolio</h2>
      <ol className="rail-list">
        {contributors.map((c) => {
          const selected = c.login === selectedLogin;
          return (
            <li key={c.login}>
              <button
                type="button"
                className={`rail-item${selected ? " selected" : ""}`}
                aria-current={selected ? "true" : undefined}
                onClick={() => onSelect(c.login)}
              >
                <span className="rail-rank">{c.rank}</span>
                <span className="rail-login">
                  {c.login}
                  {c.tieNote !== undefined && (
                    <span className="pill pill-tie" title={c.tieNote}>
                      tie
                    </span>
                  )}
                </span>
                <span className="rail-score num">{fmtScore(c.portfolioScore)}</span>
                {/* Selection is border + rank fill + this glyph — never color alone. */}
                {selected && (
                  <span className="rail-current" aria-hidden="true">
                    <IconChevron />
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
