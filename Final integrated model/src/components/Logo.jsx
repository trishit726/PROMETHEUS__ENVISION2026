/**
 * Monochrome orbital mark: square outline with a thin orbit ellipse
 * crossing a small filled dot. 1.5px strokes using currentColor.
 * Ellipse rotates 180deg over 400ms when hovered (or parent .group is hovered).
 */
export function Logo({ size = 18, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`logo-mark shrink-0 ${className}`}
    >
      {/* Square outer frame */}
      <rect
        x="2.75"
        y="2.75"
        width="18.5"
        height="18.5"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      {/* Orbit ellipse (rotates 180deg on hover via CSS) */}
      <ellipse
        cx="12"
        cy="12"
        rx="7.5"
        ry="3.1"
        stroke="currentColor"
        strokeWidth="1.5"
        className="logo-orbit"
      />
      {/* Small filled center dot */}
      <circle cx="12" cy="12" r="2.1" fill="currentColor" />
    </svg>
  );
}
