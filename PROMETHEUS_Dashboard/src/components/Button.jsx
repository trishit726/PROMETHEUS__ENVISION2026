/**
 * Square monochrome button.
 * Hover always inverts black <-> white cleanly with zero border-radius.
 */
export function Button({
  children,
  variant = 'outline',
  size = 'md',
  icon: Icon,
  iconRight: IconRight,
  type = 'button',
  disabled = false,
  className = '',
  ...props
}) {
  const sizes = {
    sm: 'px-3 py-1.5 text-micro',
    md: 'px-4 py-2.5 text-label',
    lg: 'px-6 py-3 text-label',
  };

  const variants = {
    solid:
      'border border-inv-bg bg-inv-bg text-inv-fg hover:bg-bg hover:text-fg hover:border-fg',
    outline:
      'border border-fg bg-transparent text-fg hover:bg-inv-bg hover:text-inv-fg hover:border-inv-bg',
    ghost:
      'border border-line bg-transparent text-fg-muted hover:bg-inv-bg hover:text-inv-fg hover:border-inv-bg',
  };

  return (
    <button
      type={type}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 font-mono uppercase tracking-[0.08em] transition-colors duration-fast disabled:pointer-events-none disabled:opacity-40 ${
        sizes[size] || sizes.md
      } ${variants[variant] || variants.outline} ${className}`}
      {...props}
    >
      {Icon ? <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} /> : null}
      <span>{children}</span>
      {IconRight ? (
        <IconRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
      ) : null}
    </button>
  );
}
