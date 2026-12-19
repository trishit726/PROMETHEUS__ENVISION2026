import { Contrast, Menu, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useUtcClock } from '../hooks/useUtcClock';
import { useLenisScroll } from '../hooks/LenisContext';
import { STICKY_FILTER_NAV_SYNC } from '../config';
import { Logo } from './Logo';
import { Magnetic } from './Magnetic';

const NAV_LINKS = [
  { id: 'ops-models', label: 'MODELS' },
  { id: 'ops-heatmaps', label: 'HEATMAPS' },
  { id: 'ops-inspector', label: 'INSPECTOR' },
  { id: 'overview', label: 'M2 REPLAY' },
];

/**
 * Fixed 56px monochrome top navigation bar.
 * Left: SAT-07 | Centre: section links | Right: live UTC clock + theme invert toggle.
 */
export function TopNav({
  vehicle = 'SAT-07',
  health = 'NOMINAL',
  theme,
  onToggleTheme,
  onDemo,
  activeSection = 'overview',
}) {
  const utc = useUtcClock();
  const { scrollToSection } = useLenisScroll();
  const [menuOpen, setMenuOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const lastYRef = useRef(0);

  // Hide nav on scroll down, show on scroll up (kept visible when menu open)
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      const delta = y - lastYRef.current;
      if (y > 96 && delta > 6 && !menuOpen) {
        setHidden(true);
      } else if (delta < -6 || y <= 96) {
        setHidden(false);
      }
      lastYRef.current = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [menuOpen]);

  // Expose nav visibility on <html> so sticky filter bars glide cleanly without context churn
  useEffect(() => {
    const syncHidden = STICKY_FILTER_NAV_SYNC && hidden;
    document.documentElement.setAttribute('data-nav-hidden', syncHidden ? 'true' : 'false');
    return () => {
      document.documentElement.setAttribute('data-nav-hidden', 'false');
    };
  }, [hidden]);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const handleNavClick = (e, id) => {
    e.preventDefault();
    setMenuOpen(false);
    scrollToSection(id);
  };

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 border-b border-line bg-bg transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        hidden ? '-translate-y-full' : 'translate-y-0'
      }`}
    >
      <div className="mx-auto grid h-nav max-w-shell grid-cols-12 items-center px-4 md:px-6">
        {/* Left: Logo mark + Vehicle identifier */}
        <div className="col-span-5 flex items-center gap-3 md:col-span-3">
          <a
            href="#top"
            onClick={(e) => handleNavClick(e, 'top')}
            className="group inline-flex items-center gap-2 font-mono text-label font-semibold uppercase tracking-[0.14em] text-fg transition-colors hover:bg-inv-bg hover:text-inv-fg"
          >
            <Logo size={18} />
            <span>{vehicle}</span>
          </a>
          <span className="hidden h-3 w-px bg-line sm:inline-block" aria-hidden="true" />
          <span className="hidden font-mono text-micro uppercase tracking-[0.1em] text-fg-subtle sm:inline-block">
            {health}
          </span>
        </div>

        {/* Centre: Navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center justify-center md:col-span-6 md:flex"
        >
          <ul className="flex items-center border-x border-line">
            {NAV_LINKS.map((link) => {
              const isActive = activeSection === link.id;
              return (
                <li key={link.id} className="border-r border-line last:border-r-0">
                  <a
                    href={`#${link.id}`}
                    onClick={(e) => handleNavClick(e, link.id)}
                    className={`block px-2.5 py-4 font-mono text-label uppercase tracking-[0.08em] transition-colors duration-fast lg:px-4 ${
                      isActive
                        ? 'bg-inv-bg text-inv-fg'
                        : 'text-fg-muted hover:bg-inv-bg hover:text-inv-fg'
                    }`}
                  >
                    {link.label}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Right: Live UTC clock + DEMO button + Theme invert toggle */}
        <div className="col-span-7 flex items-center justify-end gap-2 md:col-span-3 md:gap-2.5">
          <span
            aria-label="Current UTC time"
            className="hidden font-mono text-micro uppercase tracking-[0.08em] text-fg-muted tabular xl:inline-block"
          >
            {utc}
          </span>

          <Magnetic>
            <button
              type="button"
              onClick={onDemo}
              title="Open historical telemetry replay"
              className="inline-flex h-8 items-center border border-inv-bg bg-inv-bg px-2.5 font-mono text-micro font-medium uppercase tracking-[0.1em] text-inv-fg transition-colors duration-fast hover:bg-bg hover:text-fg hover:border-fg"
            >
              DEMO
            </button>
          </Magnetic>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'inverted light' : 'dark'} theme`}
            title={`Invert theme (${theme === 'dark' ? 'DARK' : 'LIGHT'})`}
            className="inline-flex h-8 items-center gap-1.5 border border-line px-2.5 font-mono text-micro uppercase tracking-[0.1em] text-fg transition-colors duration-fast hover:border-inv-bg hover:bg-inv-bg hover:text-inv-fg"
          >
            <Contrast className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span className="hidden sm:inline">{theme === 'dark' ? 'INV' : 'DRK'}</span>
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-8 w-8 items-center justify-center border border-line text-fg transition-colors hover:bg-inv-bg hover:text-inv-fg md:hidden"
          >
            {menuOpen ? (
              <X className="h-3.5 w-3.5" strokeWidth={1.5} />
            ) : (
              <Menu className="h-3.5 w-3.5" strokeWidth={1.5} />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {menuOpen ? (
        <nav
          id="mobile-nav-drawer"
          aria-label="Mobile navigation"
          className="border-t border-line bg-bg md:hidden"
        >
          <div className="flex items-center justify-between border-b border-line px-4 py-2 font-mono text-micro uppercase tracking-[0.1em] text-fg-subtle tabular">
            <span>SYS CLOCK</span>
            <span>{utc}</span>
          </div>
          <ul className="grid grid-cols-2">
            {NAV_LINKS.map((link) => (
              <li key={link.id} className="border-b border-r border-line">
                <a
                  href={`#${link.id}`}
                  onClick={(e) => handleNavClick(e, link.id)}
                  className="block px-4 py-3 font-mono text-label uppercase tracking-[0.08em] text-fg hover:bg-inv-bg hover:text-inv-fg"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </header>
  );
}
