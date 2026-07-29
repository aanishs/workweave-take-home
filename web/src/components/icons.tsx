/**
 * The single icon family (DESIGN.md §6): inline SVG, currentColor, decorative
 * by default — interactive parents carry the accessible name.
 */

interface IconProps {
  size?: number;
}

function svgProps(size: number) {
  return {
    width: size,
    height: size,
    viewBox: "0 0 16 16",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    focusable: false,
  };
}

/** Right-pointing chevron; rotate via CSS for expanded/selected states. */
export function IconChevron({ size = 12 }: IconProps) {
  return (
    <svg {...svgProps(size)}>
      <polyline points="6 3.5 11 8 6 12.5" />
    </svg>
  );
}

/** External link (arrow out of corner). */
export function IconExternal({ size = 11 }: IconProps) {
  return (
    <svg {...svgProps(size)}>
      <path d="M4.5 11.5 11.5 4.5" />
      <path d="M6 4.5h5.5V10" />
    </svg>
  );
}

export function IconClose({ size = 12 }: IconProps) {
  return (
    <svg {...svgProps(size)}>
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  );
}

export function IconWarning({ size = 14 }: IconProps) {
  return (
    <svg {...svgProps(size)}>
      <path d="M8 2.2 14.6 13.4H1.4L8 2.2Z" />
      <path d="M8 6.6v3" />
      <path d="M8 11.9v.1" />
    </svg>
  );
}
