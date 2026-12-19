/**
 * Strict square monochrome label tag.
 * Variants: outline | inverted | subtle | hatched
 */
export function Tag({ children, variant = 'outline', className = '' }) {
  const variants = {
    outline: 'border border-line-strong bg-transparent text-fg',
    inverted: 'border border-inv-bg bg-inv-bg text-inv-fg font-medium',
    subtle: 'border border-line bg-surface-alt text-fg-muted',
    hatched: 'border border-fg bg-bg text-fg hatch-pattern font-medium',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap px-2 py-0.5 font-mono text-micro uppercase tracking-[0.1em] tabular ${
        variants[variant] || variants.outline
      } ${className}`}
    >
      {children}
    </span>
  );
}
