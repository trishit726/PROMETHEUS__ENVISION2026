/**
 * Horizontal monochrome marquee ticker strip fed via props.
 */
export function Ticker({ items = [] }) {
  if (!items.length) return null;

  const loop = [...items, ...items];

  return (
    <div
      aria-label="Live telemetry readout strip"
      className="relative w-full overflow-hidden border-y border-line bg-surface py-2"
    >
      <div className="marquee-track">
        {loop.map((item, idx) => (
          <span
            key={`${item}-${idx}`}
            className="inline-flex items-center gap-6 px-6 font-mono text-micro uppercase tracking-[0.12em] text-fg-muted tabular"
          >
            <span>{item}</span>
            <span aria-hidden="true" className="text-fg-subtle">
              +
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}
