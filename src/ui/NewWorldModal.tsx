import { useEffect, useRef, useState } from 'react';
import { Check, Dices, Globe, Lock, Sparkles, X } from 'lucide-react';
import { PLANET_SIZES, PLANET_TYPES } from '../sim/data/catalog';
import { LEGACY_BONUS_CATALOG, getUnlockedLegacies } from '../sim/megaprojects';
import { PLANET_NAMES } from '../sim/names';
import { LegacyBonusId, PlanetSize, PlanetType } from '../sim/types';

export interface NewWorldModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (opts: {
    planetName: string;
    seed: number;
    planetType: PlanetType;
    planetSize: PlanetSize;
    activeLegacy: LegacyBonusId | null;
  }) => void;
}

function randomSeed(): number {
  return Math.floor(Math.random() * 899_999) + 100_000;
}

function randomPlanetName(): string {
  return PLANET_NAMES[Math.floor(Math.random() * PLANET_NAMES.length)];
}

export function NewWorldModal({ open, onClose, onCreate }: NewWorldModalProps) {
  const [planetName, setPlanetName] = useState<string>(() => randomPlanetName());
  const [seedText, setSeedText] = useState<string>(() => String(randomSeed()));
  const [planetType, setPlanetType] = useState<PlanetType>('earthlike');
  const [planetSize, setPlanetSize] = useState<PlanetSize>('normal');
  const [activeLegacy, setActiveLegacy] = useState<LegacyBonusId | null>(null);
  const [unlockedLegacies, setUnlockedLegacies] = useState<LegacyBonusId[]>(() => getUnlockedLegacies());
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setUnlockedLegacies(getUnlockedLegacies());
      dialogRef.current?.focus();
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(seedText.replace(/[^0-9]/g, ''), 10);
    const seed = Number.isFinite(parsed) && parsed > 0 ? parsed : randomSeed();
    const finalName = planetName.trim() || randomPlanetName();
    onCreate({ planetName: finalName, seed, planetType, planetSize, activeLegacy });
    // Prepare fresh defaults for next time
    setPlanetName(randomPlanetName());
    setSeedText(String(randomSeed()));
  };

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
        aria-labelledby="new-world-title"
        tabIndex={-1}
        className="obs-panel-strong obs-reticle flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-xl text-[#eef4fa] outline-none"
      >
        {/* Header */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[#2a384a] bg-[#121821]/85 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#2a384a] bg-[#1a2330] text-[#67d4f1]">
              <Globe className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="new-world-title"
                className="font-display truncate text-lg font-semibold tracking-tight text-[#eef4fa]"
              >
                Neue Welt erschaffen
              </h2>
              <p className="truncate text-xs text-[#93a4b8]">
                Forme einen neuen lebendigen Planeten mit eigenem Klima & Ursprungsvolk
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
            <span className="font-display hidden text-xs text-[#93a4b8] sm:inline">ESC</span>
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Form */}
        <form onSubmit={handleSubmit} className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Planet Name */}
            <div className="space-y-1.5">
              <label
                htmlFor="planet-name-input"
                className="font-display block text-xs font-semibold text-[#93a4b8]"
              >
                Planetenname
              </label>
              <div className="flex gap-1.5">
                <input
                  id="planet-name-input"
                  type="text"
                  maxLength={32}
                  value={planetName}
                  onChange={(e) => setPlanetName(e.target.value)}
                  placeholder="z. B. Aethel"
                  className="w-full rounded-xl border border-[#2a384a] bg-[#121821] px-3 py-2 text-sm text-[#eef4fa] placeholder:text-[#93a4b8]/70 outline-none transition focus:border-[#67d4f1]"
                />
                <button
                  type="button"
                  onClick={() => setPlanetName(randomPlanetName())}
                  className="shrink-0 rounded-xl border border-[#2a384a] bg-[#1a2330] px-2.5 text-[#93a4b8] transition hover:border-[#67d4f1]/60 hover:text-[#eef4fa] cursor-pointer"
                  title="Zufälliger Name"
                >
                  <Dices className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Seed */}
            <div className="space-y-1.5">
              <label
                htmlFor="planet-seed-input"
                className="font-display block text-xs font-semibold text-[#93a4b8]"
              >
                Welt-Seed
              </label>
              <div className="flex gap-1.5">
                <input
                  id="planet-seed-input"
                  type="text"
                  inputMode="numeric"
                  value={seedText}
                  onChange={(e) => setSeedText(e.target.value)}
                  placeholder="123456"
                  className="font-display w-full rounded-xl border border-[#2a384a] bg-[#121821] px-3 py-2 text-sm tabular-nums text-[#eef4fa] placeholder:text-[#93a4b8]/70 outline-none transition focus:border-[#67d4f1]"
                />
                <button
                  type="button"
                  onClick={() => setSeedText(String(randomSeed()))}
                  className="shrink-0 rounded-xl border border-[#2a384a] bg-[#1a2330] px-2.5 text-[#93a4b8] transition hover:border-[#67d4f1]/60 hover:text-[#eef4fa] cursor-pointer"
                  title="Neuer Zufalls-Seed"
                >
                  <Dices className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {/* 3 Planet Sizes */}
          <div className="space-y-2.5">
            <span className="font-display block text-xs font-semibold text-[#93a4b8]">
              Weltgröße
            </span>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {PLANET_SIZES.map((ps) => {
                const selected = planetSize === ps.id;
                return (
                  <button
                    key={ps.id}
                    type="button"
                    onClick={() => setPlanetSize(ps.id)}
                    className={`obs-card flex flex-col gap-1.5 rounded-xl p-3 text-left transition cursor-pointer ${
                      selected
                        ? 'border-[#67d4f1] bg-[#67d4f1]/12 ring-1 ring-[#67d4f1]/35'
                        : 'hover:border-[#67d4f1]/45'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-display text-sm font-semibold text-[#eef4fa]">
                        <span className="text-base leading-none">{ps.icon}</span>
                        <span>{ps.label}</span>
                      </span>
                      {selected ? (
                        <Check className="h-4 w-4 shrink-0 text-[#67d4f1]" />
                      ) : (
                        <span className="font-display text-xs tabular-nums text-[#93a4b8]">
                          {ps.areaBadge}
                        </span>
                      )}
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-display text-xs font-medium tabular-nums text-[#eef4fa]">
                        {ps.tileCount.toLocaleString('de-DE')} 6-Ecke
                      </span>
                      {selected && (
                        <span className="font-display text-xs tabular-nums text-[#67d4f1]">
                          {ps.areaBadge}
                        </span>
                      )}
                    </div>
                    <p className="text-xs leading-snug text-[#93a4b8]">{ps.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5 Planet Types */}
          <div className="space-y-2.5">
            <span className="font-display block text-xs font-semibold text-[#93a4b8]">
              Planetentyp
            </span>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {PLANET_TYPES.map((pt) => {
                const selected = planetType === pt.id;
                return (
                  <button
                    key={pt.id}
                    type="button"
                    onClick={() => setPlanetType(pt.id)}
                    className={`obs-card flex items-start gap-3 rounded-xl p-3.5 text-left transition cursor-pointer ${
                      selected
                        ? 'border-[#67d4f1] bg-[#67d4f1]/12 ring-1 ring-[#67d4f1]/35'
                        : 'hover:border-[#67d4f1]/45'
                    }`}
                  >
                    <span className="text-2xl leading-none">{pt.icon}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-semibold text-[#eef4fa]">
                          {pt.label}
                        </span>
                        {selected && <Check className="h-4 w-4 shrink-0 text-[#67d4f1]" />}
                      </div>
                      <p className="mt-1 text-xs leading-snug text-[#93a4b8]">{pt.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* New Game+ Legacy Selector */}
          <div className="space-y-2.5 border-t border-[#2a384a] pt-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-xs font-semibold text-[#93a4b8]">
                Vermächtnis (Neues Spiel+)
              </span>
              <span className="font-display text-xs tabular-nums text-[#93a4b8]">
                {unlockedLegacies.length}/{LEGACY_BONUS_CATALOG.length} freigeschaltet
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {LEGACY_BONUS_CATALOG.map((leg) => {
                const unlocked = unlockedLegacies.includes(leg.id);
                const selected = unlocked && activeLegacy === leg.id;
                return (
                  <button
                    key={leg.id}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => setActiveLegacy((cur) => (cur === leg.id ? null : leg.id))}
                    className={`obs-card flex items-start gap-2.5 rounded-xl p-3 text-left transition ${
                      !unlocked
                        ? 'cursor-not-allowed opacity-60'
                        : selected
                          ? 'cursor-pointer border-[#f5b942] bg-[#f5b942]/12 ring-1 ring-[#f5b942]/40'
                          : 'cursor-pointer hover:border-[#67d4f1]/50'
                    }`}
                  >
                    <span className="text-lg leading-none">{leg.icon}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-display truncate text-xs font-semibold text-[#eef4fa]">
                          {leg.label}
                        </span>
                        {selected ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-[#f5b942]" />
                        ) : !unlocked ? (
                          <Lock className="h-3.5 w-3.5 shrink-0 text-[#93a4b8]" />
                        ) : null}
                      </div>
                      <p className="mt-1 text-xs leading-snug text-[#93a4b8]">
                        {unlocked ? leg.desc : leg.unlockHint}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Footer CTA */}
          <div className="flex items-center justify-end gap-2.5 border-t border-[#2a384a] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#2a384a] bg-[#1a2330]/75 px-4 py-2 text-xs font-semibold text-[#93a4b8] transition hover:border-[#67d4f1]/50 hover:text-[#eef4fa] cursor-pointer"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#67d4f1] px-5 py-2 text-xs font-semibold text-[#0b0f14] transition hover:bg-[#8be0f7] cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Welt erschaffen</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
