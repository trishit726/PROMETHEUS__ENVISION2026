import { Panel } from './Panel';
import { Tag } from './Tag';

/**
 * Chart container wrapping Panel with built-in monochrome skeleton
 * and hatched empty states.
 */
export function ChartFrame({
  label,
  meta,
  loading = false,
  empty = false,
  emptyTitle = 'NO TELEMETRY SIGNAL',
  emptyDetail = 'AWAITING ADAPTER PAYLOAD IN PUBLIC/DATA',
  heightClass = 'min-h-[260px]',
  legend,
  children,
  className = '',
}) {
  return (
    <Panel
      label={label}
      meta={meta}
      crosshairs
      noPadding
      className={className}
    >
      <div className={`relative w-full ${heightClass}`}>
        {loading ? (
          <div
            role="status"
            aria-label="Loading chart data"
            className="flex h-full min-h-[260px] flex-col justify-between p-5"
          >
            <div className="flex items-center justify-between">
              <div className="skeleton-bar h-3 w-36" />
              <div className="skeleton-bar h-3 w-16" />
            </div>
            <div className="my-6 flex flex-1 flex-col justify-center gap-3">
              <div className="skeleton-bar h-px w-full" />
              <div className="skeleton-bar h-10 w-full" />
              <div className="skeleton-bar h-px w-full" />
              <div className="skeleton-bar h-14 w-5/6" />
              <div className="skeleton-bar h-px w-full" />
              <div className="skeleton-bar h-6 w-2/3" />
            </div>
            <div className="flex items-center justify-between">
              <div className="skeleton-bar h-2.5 w-20" />
              <div className="skeleton-bar h-2.5 w-20" />
              <div className="skeleton-bar h-2.5 w-20" />
            </div>
          </div>
        ) : empty ? (
          <div className="hatch-pattern flex h-full min-h-[260px] flex-col items-center justify-center p-8 text-center">
            <div className="border border-line-strong bg-bg px-6 py-5">
              <Tag variant="inverted" className="mb-3">
                NO DATA
              </Tag>
              <p className="font-mono text-label uppercase tracking-[0.08em] text-fg">
                {emptyTitle}
              </p>
              <p className="mt-1.5 font-mono text-micro uppercase tracking-[0.1em] text-fg-subtle">
                {emptyDetail}
              </p>
            </div>
          </div>
        ) : (
          <div className="h-full w-full p-5">{children}</div>
        )}
      </div>

      {legend ? (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-line px-4 py-2.5 font-mono text-micro uppercase tracking-[0.1em] text-fg-muted">
          {legend}
        </div>
      ) : null}
    </Panel>
  );
}
