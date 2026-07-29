# PostHog Impact Dashboard — Design System

> This is an unbranded take-home. It borrows useful visual principles from
> Workweave without presenting itself as an official Workweave product or
> reproducing Workweave's proprietary design assets.

## 0. Product character

- **Product:** a read-only, evidence-cited engineering-impact dashboard for a
  busy PostHog engineering leader and take-home reviewer.
- **Job to be done:** identify the five engineers with the strongest
  GitHub-observable impact and understand the evidence behind the ranking.
- **Governing idea:** **I can understand and verify the ranking in seconds.**
- **It should feel:** rigorous, direct, warm, and quietly confident.
- **It should never feel:** gamified, judgmental, flashy, or falsely precise.
- **Optimize first for:** comprehension, trust, scan speed, and evidence
  legibility.

When visual novelty conflicts with evidence clarity, evidence clarity wins.

## 1. Brand boundary

This project may borrow these Workweave characteristics:

- Warm cream canvas and white surfaces
- Espresso headings and charcoal body text
- A single coral/orange interaction accent
- Compact semibold labels
- Rounded, mostly flat cards with restrained borders and shadows
- Friendly details inside an otherwise analytical interface

It must not copy Workweave's complete marketing-page composition, proprietary
font files, illustrations, or distinctive product screens.

The Workweave wordmark may appear once, quietly, as a small attribution or
visual signature. It must not imply sponsorship or turn the page into a
co-branded product. Use only an asset the project owner has supplied or approved;
do not scrape one from the public website.

Wooly may appear as a small, nonfunctional Easter egg. Wooly must not:

- Compete with the ranking or evidence
- Carry meaning, navigation, status, or instructions
- Consume scarce space at the 1280 × 700 target viewport
- Animate continuously
- Be required to understand or complete the experience

Treat the Easter egg as decorative (`aria-hidden="true"` with empty alternative
text when rendered as an image). Use an owner-supplied or explicitly approved
asset rather than copying an asset from the public website.

## 2. Core design principles

### 2.1 Evidence first

The score is an index into the evidence, not the conclusion. Selecting an
engineer must immediately reveal a concise impact thesis, the strongest cited
contributions, the portfolio formula, and the limits of the available data.

### 2.2 Make verification cheap

The ranking and its explanation belong in the same viewport. Use progressive
disclosure for supporting detail, not for the core reason an engineer ranked.
Contribution titles and citations should read like evidence, not promotional
copy.

### 2.3 Describe GitHub-observable impact honestly

Never frame this dashboard as a complete performance evaluation. The bundled
snapshot reflects observable public GitHub work during a defined window. Keep
negative evidence, uncertainty, reviewed counts, and counterfactuals explicit.

### 2.4 Build hierarchy through restraint

Use typography, spacing, grouping, surface contrast, and borders before adding
shadows, gradients, decoration, or motion. Coral is scarce: selection, primary
interaction, and essential emphasis only.

### 2.5 Prefer one coherent system

Reuse existing tokens and components. Name new tokens by purpose rather than by
appearance. Do not scatter raw colors, arbitrary spacing, transition values, or
z-indexes through component files.

### 2.6 Design the real states

Loading, fixture/demo data, incomplete evidence, verification failure, empty
results, and methodology overlays are product states—not implementation details.

### 2.7 Accessibility is part of the component contract

Keyboard access, visible focus, sufficient contrast, semantic structure,
reduced motion, and accessible overlay behavior ship with the interaction.

## 3. Canonical visual tokens

The canonical implementation is `web/src/styles.css`. Migrate hard-coded values
to semantic custom properties there rather than creating a second token source.

### 3.1 Core palette

These colors intentionally echo Workweave's public visual palette without
copying its complete design system.

| Role | Token | Value | Use |
|---|---|---:|---|
| Canvas | `--canvas` / current `--cream` | `#F5F3F2` | Page background |
| Surface | `--surface` / current `--card` | `#FFFFFF` | Primary panels and cards |
| Raised soft surface | `--surface-soft` | `#FBF9F9` | Quiet grouped content |
| Recessed surface | `--surface-recessed` | `#EEECEA` | Inset evidence and controls |
| Heading | `--text-heading` / current `--espresso` | `#54251F` | Headings and strongest labels |
| Primary text | `--text-primary` / current `--ink` | `#2A2A2A` | Body and evidence text |
| Muted text | `--text-muted` / current `--muted` | `#7E746D` | Metadata and secondary explanation |
| Subtle border | `--border-subtle` / current `--line` | `#E8E4E0` | Dividers and card boundaries |
| Primary accent | `--action-primary` / current `--accent` | `#EA5F3E` | Selection and primary interaction |
| Accent hover | `--action-primary-hover` | `#D8532F` | Hover/active state after contrast review |
| Accent soft | `--action-soft` / current `--accent-soft` | `#FCEBE4` | Selected or emphasized background |
| Positive soft | `--success-soft` / current `--sage-soft` | `#EAF2E0` | Positive evidence background |
| Positive text | `--success-text` / current `--sage-ink` | `#3F6428` | Positive evidence text |

Status colors must have both a background and a text/icon token. Color cannot be
the only carrier of status. Validate every foreground/background pair against
WCAG AA; do not assume a palette color is safe for small text.

### 3.2 Type

Do not use or download PP Mori. The project does not hold a license for it.

- **UI and display:** `Inter`, followed by the existing system-ui stack
- **Technical evidence and numeric detail:** `JetBrains Mono`, followed by the
  existing `ui-monospace` stack
- **Weights:** 400 for body, 500 for controls, 600–700 for hierarchy
- **Numbers:** use `font-variant-numeric: tabular-nums` for scores, counts,
  durations, and aligned metrics

Inter and JetBrains Mono may be self-hosted only from lawful open-source
packages. If no font files are bundled, use system fallbacks rather than a
render-blocking third-party request.

Compact density is intentional at the target viewport:

- 11–12px: short metadata, badges, and eyebrow labels only
- 13–14px: controls, rail summaries, and secondary evidence
- 14–16px: primary evidence and explanatory body text
- 20–28px: panel and page headings

Never place long-form prose at 11–12px. Use line height and contrast to protect
readability instead of shrinking content until it fits.

### 3.3 Shape, elevation, and spacing

- Canonical card and button radius: **12px**
- Small control/badge radius: **8px** or a deliberate pill for a compact label
- Primary panels: white surface, subtle border, at most one restrained shadow
- Nested evidence: border or soft background before additional elevation
- Spacing should follow a small 4px-derived scale: `4, 8, 12, 16, 20, 24, 32`
- Avoid gradients unless they communicate data; never use them to manufacture
  hierarchy

## 4. Page hierarchy

The laptop layout has four layers:

1. **Header:** framing, analysis window, record counts, snapshot timestamp, and
   methodology access.
2. **Ranking rail:** five engineers, ordered and immediately scannable.
3. **Evidence panel:** the dominant surface; selection swaps its contents
   without navigating away.
4. **Methodology drawer:** rubric, formula, funnel, exclusions, next five, and
   signal limitations.

The selected engineer must remain obvious without relying on color alone. The
evidence panel should begin with the plain-language impact thesis, followed by
the portfolio formula and the three strongest contribution records. Deeper
records can use accordions.

Avoid filters, chat, streaks, decorative activity charts, and extra navigation
unless they directly improve verification of the ranking.

## 5. Responsive contract

The primary acceptance viewport is **1280 × 700 and larger**, with no horizontal
scrolling and no page scrolling required for the core ranking experience.

- **≥1280px:** ranking rail and evidence panel remain side by side.
- **1024–1279px:** preserve the two-column relationship, tighten nonessential
  spacing, and collapse low-priority metadata before shrinking evidence text.
- **<1024px:** a graceful fallback may stack the ranking above the evidence.
  Full phone optimization is outside this take-home's required scope.
- **Methodology:** right-side drawer on laptop; full-width sheet is acceptable
  on narrow screens.

Do not hide evidence required to understand the ranking merely to preserve the
single-screen goal. If necessary, let expanded contribution detail scroll inside
the dominant evidence surface while keeping the header and ranking context clear.

## 6. Components and interaction

Every shared interactive component must define default, hover, active,
focus-visible, disabled, and pending states as applicable.

- Buttons use explicit primary, secondary, ghost, or destructive emphasis.
- Use one strongest filled action per decision area.
- Use transitions on named properties; never `transition: all`.
- Apply hover-only effects inside `@media (hover: hover)`.
- Use one coherent SVG icon family with `currentColor`; OS emoji must not serve
  as functional icons.
- Accordions expose their expanded state programmatically.
- Icon-only controls have accessible names and at least a 44 × 44px target when
  practical.
- The methodology drawer has an accessible title, closes with Escape, traps
  focus while open, and restores focus to its trigger on close.

Component source: `web/src/components/`.

## 7. State contract

- **Loading:** keep the page frame stable and use a layout-matched skeleton for
  the rail and evidence panel.
- **Fixture/demo:** state clearly when fallback data is being shown; never allow
  it to masquerade as the verified snapshot.
- **Empty:** explain why no ranking is available and which input is missing.
- **Error:** identify whether loading or verification failed and provide a safe
  reload/recovery action.
- **Partial:** distinguish incomplete evidence from zero evidence.
- **Success:** the normal dashboard is the success state; avoid a redundant
  toast.

Because the browser reads a bundled snapshot, it must never retry by contacting
GitHub at runtime.

## 8. Accessibility and motion

- All dashboard functions must be keyboard operable.
- Every interactive element keeps a visible `:focus-visible` indicator.
- Use semantic HTML before ARIA.
- Preserve logical reading and focus order when the selected engineer changes.
- Do not encode rank, confidence, positive/negative evidence, or selection with
  color alone.
- Verify reflow and zoom at the target laptop viewport.
- Gate nonessential animation behind
  `@media (prefers-reduced-motion: no-preference)`.
- Under `prefers-reduced-motion: reduce`, disable smooth scrolling and show the
  final state immediately.
- Decorative Wooly treatment follows the same reduced-motion rule and remains
  hidden from assistive technology.

## 9. Content and product truth

Voice is **direct, evidence-first, precise, and appropriately cautious**.

- Prefer short declarative labels.
- Say “GitHub-observable impact,” not total performance or engineer quality.
- Separate facts, derived metrics, and inference in both data and presentation.
- Pair conclusions with citations and make uncertainty visible.
- Avoid shipped-tense, causal, or comparative claims the snapshot cannot prove.
- Contribution titles describe the work and effect; they do not praise the
  person.
- Counterfactuals must be tagged as inference.
- Methodology copy explains formulas and exclusions in plain language.

Canonical data and claim controls:

- `web/src/lib/schemas.ts`
- `web/src/lib/loadSnapshot.ts`
- `scripts/verify.ts`
- `scripts/publish.ts`

## 10. Privacy and data boundary

The experience uses public GitHub evidence in a schema-validated bundled
snapshot. The browser must not call GitHub, read secrets, or expose tokens.

- No credentials in source, bundles, screenshots, fixtures, logs, or analytics
- No invented contribution details or citations
- No private employee or performance data
- No language implying the dashboard is an employment evaluation
- Keep the bundle secret scan and citation/evidence validation in the release
  gate

## 11. Forbidden patterns

- Raw colors when a semantic token exists
- Arbitrary spacing, shadows, radii, or z-index values
- Multiple competing coral calls to action
- Invisible focus indicators
- Color-only status or selection
- Titleless dialogs or drawers
- Spinner-only page loading
- Recoverable errors without recovery controls
- `transition: all`
- OS emoji as functional icons
- Proprietary PP Mori font files or copied Workweave web assets
- Marketing-page decoration that displaces ranking evidence
- Unsupported performance claims
- Runtime GitHub calls or secrets in the client bundle

## 12. Definition of done

A UI change is complete when:

- The ranking and its explanation remain understandable at 1280 × 700.
- It uses canonical tokens and existing primitives.
- Facts, derived metrics, and inferences remain distinguishable.
- Loading, fixture, partial, empty, and failure states are honest.
- Keyboard, focus, contrast, semantics, and overlay behavior are verified.
- Reduced-motion behavior is verified when motion exists.
- The browser bundle contains no secrets and makes no GitHub calls.
- Evidence, citation, schema, type, and build checks pass.
- This document is updated if the change establishes a new convention.

## 13. Source map

| Concern | Canonical source |
|---|---|
| Product character and principles | `DESIGN.md` |
| Assignment and audience | `01-task.md` |
| Product vocabulary and claim boundaries | `CONTEXT.md` |
| Interaction and acceptance plan | `02-plan.md` |
| Color, typography, spacing, layout | `web/src/styles.css` |
| Application shell | `web/src/App.tsx` |
| Header | `web/src/components/Header.tsx` |
| Ranking rail | `web/src/components/Rail.tsx` |
| Evidence surface | `web/src/components/EvidencePanel.tsx` |
| Methodology overlay | `web/src/components/MethodologyDrawer.tsx` |
| Snapshot loading | `web/src/lib/loadSnapshot.ts` |
| Data contracts | `web/src/lib/schemas.ts` |
| Evidence and claim verification | `scripts/verify.ts`, `scripts/publish.ts` |
| Automated schema and scoring tests | `scripts/schemas.test.ts`, `scripts/score.test.ts` |

## 14. Known exceptions

| Exception | Reason | Removal condition |
|---|---|---|
| Metadata may use 11–12px text | The one-screen evidence dashboard requires deliberate compact density | Keep only while contrast, line height, and scan testing remain acceptable |
| Full phone design is not required | The assignment's primary acceptance target is a laptop at 1280 × 700+ | Revisit if the dashboard becomes a production product |
| Wordmark and Wooly are optional flourishes | Explicitly approved for this take-home, but it remains unbranded | Use only approved assets and remove if they imply official affiliation |

## 15. Migration backlog

- [ ] Rename visual CSS variables to semantic roles while preserving the current
      palette.
- [ ] Normalize primary card and control radii around the 12px system.
- [ ] Add global `:focus-visible` styling.
- [ ] Add `prefers-reduced-motion` behavior.
- [ ] Add the 1024px responsive fallback and verify no horizontal scrolling.
- [ ] Add focus trapping to the methodology drawer and verify focus return.
- [ ] Replace functional Unicode emoji/glyphs with coherent accessible SVG
      icons.
- [ ] Upgrade plain loading and error text to the documented state contract.
- [ ] Add automated accessibility and contrast checks.
- [ ] Audit raw danger/status colors and move them into semantic tokens.
- [ ] Verify the 1280 × 700 and 1440 × 900 layouts after every material visual
      change.
