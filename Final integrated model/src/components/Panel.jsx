/**
 * Square container panel with 1px hairline border and top-left mono label.
 */
export function Panel({
  label,
  meta,
  children,
  crosshairs = false,
  noPadding = false,
  className = '',
  bodyClassName = '',
}) {
  return (
    <div
      className={`relative border border-line bg-surface text-fg ${className}`}
    >
      {crosshairs ? (
        <>
          <span aria-hidden="true" className="crosshair-mark -left-[5px] -top-[5px]" />
          <span aria-hidden="true" className="crosshair-mark -right-[5px] -top-[5px]" />
          <span aria-hidden="true" className="crosshair-mark -bottom-[5px] -left-[5px]" />
          <span aria-hidden="true" className="crosshair-mark -bottom-[5px] -right-[5px]" />
        </>
      ) : null}

      {(label || meta) ? (
        <div className="flex items-center justify-between gap-4 border-b border-line px-4 py-2.5">
          {label ? (
            <span className="font-mono text-label uppercase tracking-[0.08em] text-fg-muted">
              {label}
            </span>
          ) : (
            <span />
          )}
          {meta ? (
            <div className="font-mono text-micro uppercase tracking-[0.1em] text-fg-subtle tabular">
              {meta}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className={`${noPadding ? '' : 'p-5'} ${bodyClassName}`}>
        {children}
      </div>
    </div>
  );
}
