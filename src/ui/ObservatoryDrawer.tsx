import { ReactNode, useEffect, useRef } from 'react';
import { X } from 'lucide-react';

export interface ObservatoryDrawerProps {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  headerExtra?: ReactNode;
  onClose: () => void;
  /** Tailwind max-width class, e.g. 'max-w-4xl' or 'max-w-5xl' */
  maxWidthClass?: string;
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * Shared Observatory Drawer shell used by all Orbis overlay drawers
 * (Fügungen, Artefakte, Museum, Völkerübersicht, Raumfahrt).
 * Guarantees consistent graphite-hairline aesthetics, backdrop dismiss,
 * focus on open, and high-contrast readability.
 */
export function ObservatoryDrawer({
  title,
  subtitle,
  icon,
  headerExtra,
  onClose,
  maxWidthClass = 'max-w-4xl',
  children,
  footer,
}: ObservatoryDrawerProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#06090e]/70 p-4 backdrop-blur-[3px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`obs-panel-strong obs-reticle flex max-h-[86vh] w-full ${maxWidthClass} flex-col overflow-hidden rounded-xl text-[#eef4fa] outline-none`}
      >
        {/* Crisp Observatory Header */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[#2a384a] bg-[#121821]/85 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            {icon && (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#2a384a] bg-[#1a2330] text-lg leading-none">
                {icon}
              </div>
            )}
            <div className="min-w-0">
              <h2 className="font-display truncate text-lg font-semibold tracking-tight text-[#eef4fa]">
                {title}
              </h2>
              {subtitle && (
                <p className="truncate text-xs text-[#93a4b8]">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {headerExtra}
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              title="Schließen (ESC)"
              className="flex items-center gap-1.5 rounded-lg border border-[#2a384a] bg-[#1a2330]/80 px-2.5 py-1.5 text-xs font-medium text-[#93a4b8] transition hover:border-[#67d4f1]/60 hover:text-[#eef4fa] cursor-pointer"
            >
              <span className="hidden sm:inline font-display text-[0.7rem] text-[#93a4b8]">ESC</span>
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Content */}
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>

        {/* Optional Footer */}
        {footer && (
          <footer className="shrink-0 border-t border-[#2a384a] bg-[#121821]/80 px-5 py-3">
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}
