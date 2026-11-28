import { useEffect, useRef } from 'react';
import { Compass, Globe, Play, Sparkles, X } from 'lucide-react';
import { SaveSlotList } from './LoadGameModal';

const WELCOME_DISMISSED_KEY = 'orbis_welcome_dismissed_v1';

export function isWelcomeDismissed(): boolean {
  try {
    return localStorage.getItem(WELCOME_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setWelcomeDismissed(dismissed: boolean): void {
  try {
    if (dismissed) {
      localStorage.setItem(WELCOME_DISMISSED_KEY, '1');
    } else {
      localStorage.removeItem(WELCOME_DISMISSED_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
}

export interface WelcomeModalProps {
  open: boolean;
  /** True when opened from the Help button (shows "Schließen" instead of "Diese Welt beginnen") */
  fromHelp?: boolean;
  planetName: string;
  dontShowAgain: boolean;
  onToggleDontShowAgain: (next: boolean) => void;
  onClose: () => void;
  onOpenNewWorld: () => void;
  /** Loads a named save slot from the list of existing games */
  onLoadSave: (slotName: string) => void;
}

export function WelcomeModal({
  open,
  fromHelp = false,
  planetName,
  dontShowAgain,
  onToggleDontShowAgain,
  onClose,
  onOpenNewWorld,
  onLoadSave,
}: WelcomeModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      dialogRef.current?.focus();
    }
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#06090e]/75 p-4 backdrop-blur-[4px]"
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
        aria-label="Willkommen bei Orbis"
        tabIndex={-1}
        className="obs-panel-strong obs-reticle flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl text-[#eef4fa] outline-none"
      >
        {/* Observatory Header */}
        <header className="flex items-center justify-between gap-3 border-b border-[#2a384a] bg-[#121821]/90 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#67d4f1]/45 bg-[#1a2330] text-xl">
              🌍
            </div>
            <div>
              <h1 className="font-display text-lg font-bold tracking-tight text-[#eef4fa]">
                Willkommen bei Orbis — Chronik einer Welt
              </h1>
              <p className="text-xs text-[#93a4b8]">
                {fromHelp
                  ? 'Kurz-Einführung & Orientierung für den Weltgeist'
                  : `Dein Observatorium über „${planetName}“ ist bereit`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Schließen"
            title="Schließen (ESC)"
            className="flex items-center gap-1.5 rounded-lg border border-[#2a384a] bg-[#1a2330]/80 px-2.5 py-1.5 text-xs font-medium text-[#93a4b8] transition hover:border-[#67d4f1]/60 hover:text-[#eef4fa] cursor-pointer"
          >
            <span className="hidden sm:inline font-display text-[0.7rem]">ESC</span>
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Body */}
        <div className="space-y-5 overflow-y-auto px-6 py-5">
          {/* 4-sentence core introduction: Who you are & your mission */}
          <div className="obs-card space-y-2.5 rounded-xl border-[#67d4f1]/30 p-4 text-sm leading-relaxed text-[#eef4fa]/95">
            <p>
              Du bist der <strong className="font-semibold text-[#67d4f1]">Weltgeist</strong> dieses
              jungen Planeten — ein stiller Beobachter im Orbit, der das Schicksal ganzer
              Zivilisationen lenkt, ohne sie direkt zu befehligen.
            </p>
            <p>
              Wähle den Startort deines ersten Volkes, verwalte knappe Rohstoffe und antworte auf die
              Bittopfer deiner Bewohner mit Schicksalskarten, damit sie nicht verhungern, verdursten
              oder aus Platznot stagnieren.
            </p>
            <p>
              Präge ihre Kulturen mit bis zu drei laufenden{' '}
              <strong className="font-semibold text-[#34d399]">Fügungen</strong> (Auren), sammle
              seltene <strong className="font-semibold text-[#f5b942]">Epochen-Artefakte</strong>{' '}
              als Glücksfunde und begleite Dynastien über Generationen vom ersten Lagerfeuer bis in
              den Weltraum.
            </p>
            <p>
              Jede Entscheidung formt eine einzigartige Weltgeschichte — ob friedliche Blüte,
              Rohstoffkriege oder der Aufbruch zum Mond und zu fernen Sternen.
            </p>
          </div>

          {/* Compact 3-pillar quick reference */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="obs-card rounded-lg p-3">
              <div className="font-display mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#67d4f1]">
                <Compass className="h-3.5 w-3.5" />
                <span>Steuerung</span>
              </div>
              <p className="text-xs leading-relaxed text-[#93a4b8]">
                Links ziehen = Globus drehen · Rechts ziehen = neigen · Scroll = Zoom ·{' '}
                <span className="text-[#eef4fa]">Strg + Klick</span> wählt ein 6-Eck direkt.
              </p>
            </div>

            <div className="obs-card rounded-lg p-3">
              <div className="font-display mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#34d399]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Bittopfer & Karten</span>
              </div>
              <p className="text-xs leading-relaxed text-[#93a4b8]">
                Völker opfern dir Karten für ihre Bedürfnisse. Im leuchtenden{' '}
                <span className="text-[#eef4fa]">3-Ring-Gebiet</span> gespielt zählt dein Wunder
                als Gebet erhört.
              </p>
            </div>

            <div className="obs-card rounded-lg p-3">
              <div className="font-display mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#f5b942]">
                <Globe className="h-3.5 w-3.5" />
                <span>Fügungen & Artefakte</span>
              </div>
              <p className="text-xs leading-relaxed text-[#93a4b8]">
                Max. <span className="text-[#eef4fa]">3 Fügungen</span> gleichzeitig aktiv (gegen
                ⚡/J). Bis zu <span className="text-[#eef4fa]">3 Artefakte</span> je Epoche
                einsetzbar — Rest verkaufbar.
              </p>
            </div>
          </div>

          {/* Existing games (start screen only, hidden when there are none) */}
          {!fromHelp && <SaveSlotList onLoad={onLoadSave} hideWhenEmpty title="📂 Vorhandene Spiele" />}

          {/* Open-Source & Copyright Notice */}
          <div className="border-t border-[#2a384a]/70 pt-3 text-center text-xs text-[#93a4b8]">
            © 2026 Svobi (All Rights Reserved) · Open-Source-Bibliotheken:{' '}
            <span className="text-[#eef4fa]/85">
              Three.js (MIT) · React (MIT) · Lucide Icons (ISC) · Space Grotesk & Plus Jakarta Sans (OFL 1.1)
            </span>
          </div>
        </div>

        {/* Footer Actions */}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#2a384a] bg-[#121821]/85 px-6 py-3.5">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-[#93a4b8] hover:text-[#eef4fa]">
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={(e) => onToggleDontShowAgain(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-[#2a384a] bg-[#1a2330] accent-[#67d4f1] cursor-pointer"
            />
            <span>Beim Start nicht mehr automatisch zeigen</span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenNewWorld();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2a384a] bg-[#1a2330] px-3.5 py-2 text-xs font-semibold text-[#eef4fa] transition hover:border-[#67d4f1]/60 hover:text-[#67d4f1] cursor-pointer"
            >
              <Globe className="h-3.5 w-3.5 text-[#67d4f1]" />
              <span>Neue Welt erschaffen</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#67d4f1] px-4 py-2 text-xs font-semibold text-[#0b0f14] transition hover:bg-[#8be0f7] cursor-pointer"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>{fromHelp ? 'Zurück zur Welt' : 'Diese Welt beginnen'}</span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
