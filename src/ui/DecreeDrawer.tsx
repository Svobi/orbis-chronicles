import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Globe,
  Plus,
  RotateCcw,
  ScrollText,
  ShieldAlert,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  DECREE_BY_ID,
  GLOBAL_DECREE_UPKEEP_MULT,
  MAX_OFFERED_DECREES,
  evaluateDecreeCultureFit,
  getDecreeUpkeepPerYear,
  getTotalDecreeUpkeepPerYear,
} from '../sim/decrees';
import { WorldEngine } from '../sim/engine';
import { DecreeId } from '../sim/types';
import { ObservatoryDrawer } from './ObservatoryDrawer';

export interface DecreeDrawerProps {
  engine: WorldEngine;
  initialCivId?: number | null;
  onClose: () => void;
  onFeedback: (ok: boolean, message: string) => void;
  onStateChange: () => void;
}

export function DecreeDrawer({
  engine,
  initialCivId = null,
  onClose,
  onFeedback,
  onStateChange,
}: DecreeDrawerProps) {
  const state = engine.state;
  const [view, setView] = useState<'active' | 'pick'>('active');
  const [scopeCivId, setScopeCivId] = useState<number | null>(() => {
    if (initialCivId !== null && state.civilizations.some((c) => c.id === initialCivId)) {
      return initialCivId;
    }
    return null;
  });

  useEffect(() => {
    if (scopeCivId !== null && !state.civilizations.some((c) => c.id === scopeCivId)) {
      setScopeCivId(null);
    }
  }, [scopeCivId, state.civilizations]);

  const activeCount = state.activeDecrees.length;
  const maxSlots = state.maxDecreeSlots;
  const slotsFull = activeCount >= maxSlots;
  const hasCivs = state.civilizations.length > 0;
  const selectedCiv =
    scopeCivId !== null
      ? state.civilizations.find((c) => c.id === scopeCivId) ?? null
      : null;

  const offeredSlots = state.offeredDecreeIds;
  const availableOffersCount = offeredSlots.filter((id) => id !== null).length;
  const totalUpkeep = getTotalDecreeUpkeepPerYear(state.activeDecrees);

  const handleEnact = (decreeId: DecreeId) => {
    const res = engine.enactDecree(decreeId, scopeCivId);
    onFeedback(res.ok, res.message);
    onStateChange();
    if (res.ok) {
      setView('active');
    }
  };

  const handleRevoke = (decreeId: DecreeId, civId: number | null) => {
    const res = engine.revokeDecree(decreeId, civId);
    onFeedback(res.ok, res.message);
    onStateChange();
  };

  const headerExtra = (
    <div className="flex items-center gap-2">
      <span
        className={`font-display rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums ${
          slotsFull
            ? 'border-[#f5b942]/50 bg-[#f5b942]/15 text-[#f5b942]'
            : 'border-[#67d4f1]/40 bg-[#67d4f1]/12 text-[#67d4f1]'
        }`}
      >
        {activeCount} / {maxSlots} aktiv
      </span>
      {totalUpkeep > 0 && (
        <span
          className="font-display rounded-lg border border-[#f87171]/40 bg-[#f87171]/12 px-2.5 py-1 text-xs font-semibold tabular-nums text-[#f87171]"
          title="Laufender Unterhalt aller aktiven Fügungen pro Jahr"
        >
          −{totalUpkeep.toFixed(1)} ⚡/J
        </span>
      )}
      <span className="font-display inline-flex items-center gap-1 rounded-lg border border-[#f5b942]/40 bg-[#f5b942]/12 px-2.5 py-1 text-xs font-semibold tabular-nums text-[#f5b942]">
        <Zap className="h-3.5 w-3.5" />
        <span>{Math.floor(state.worldPoints)}</span>
      </span>
    </div>
  );

  return (
    <ObservatoryDrawer
      title={view === 'active' ? 'Weltgeist-Fügungen' : 'Fügung aussuchen & starten'}
      subtitle={
        view === 'active'
          ? 'Fügungen sind Auren & Zustände eines Volkes — sie bleiben aktiv (gegen ⚡/J Unterhalt), bis du sie wieder abwählst.'
          : `Wähle eine aus deinen bis zu ${MAX_OFFERED_DECREES} angebotenen Fügungen — aktive Plätze werden erst nach Abwahl neu besetzt.`
      }
      icon={<ScrollText className="h-5 w-5 text-[#67d4f1]" />}
      headerExtra={headerExtra}
      maxWidthClass="max-w-4xl"
      onClose={onClose}
    >
      {view === 'active' ? (
        <div className="space-y-6">
          {/* Active Decrees Overview */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <h3 className="font-display flex items-center gap-2 text-sm font-semibold text-[#eef4fa]">
                  <Sparkles className="h-4 w-4 text-[#34d399]" />
                  <span>
                    Aktive Fügungen ({activeCount}/{maxSlots})
                  </span>
                </h3>
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  {Array.from({ length: maxSlots }).map((_, idx) => (
                    <span
                      key={idx}
                      className={`h-2 w-6 rounded-full border transition-colors ${
                        idx < activeCount
                          ? 'border-[#34d399]/70 bg-[#34d399]'
                          : 'border-[#2a384a] bg-[#121821]'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setView('pick')}
                disabled={slotsFull || availableOffersCount === 0}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
                  !slotsFull && availableOffersCount > 0
                    ? 'bg-[#67d4f1] text-[#0b0f14] hover:bg-[#8be0f7] cursor-pointer'
                    : 'border border-[#2a384a] bg-[#1a2330]/70 text-[#93a4b8] cursor-not-allowed'
                }`}
                title={
                  slotsFull
                    ? `Alle ${maxSlots} Plätze sind belegt — wähle zuerst eine Fügung ab.`
                    : `Aus ${availableOffersCount} von ${MAX_OFFERED_DECREES} verfügbaren Fügungen wählen`
                }
              >
                <Plus className="h-4 w-4" />
                <span>Fügung aussuchen & starten</span>
                <span className="font-display rounded-md bg-[#0b0f14]/25 px-1.5 py-0.5 text-xs tabular-nums">
                  {availableOffersCount}/{MAX_OFFERED_DECREES}
                </span>
              </button>
            </div>

            {state.activeDecrees.length === 0 ? (
              <div className="obs-card flex flex-col items-center gap-3 rounded-xl border-dashed border-[#2a384a] px-5 py-8 text-center">
                <p className="max-w-md text-sm text-[#eef4fa]">
                  Derzeit laufen keine Fügungen.
                </p>
                <p className="max-w-md text-xs leading-relaxed text-[#93a4b8]">
                  Bis zu {maxSlots} Auren können gleichzeitig auf einzelne Völker oder weltweit wirken.
                  Dir stehen aktuell {availableOffersCount} zufällige Fügungen zur Auswahl bereit.
                </p>
                <button
                  type="button"
                  onClick={() => setView('pick')}
                  className="mt-1 inline-flex items-center gap-2 rounded-lg bg-[#67d4f1] px-4 py-2 text-xs font-semibold text-[#0b0f14] transition hover:bg-[#8be0f7] cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>Fügung aussuchen & starten</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {state.activeDecrees.map((active) => {
                  const meta = DECREE_BY_ID.get(active.id);
                  if (!meta) return null;
                  const targetCiv =
                    active.civId !== null
                      ? state.civilizations.find((c) => c.id === active.civId) ?? null
                      : null;
                  const upkeep = getDecreeUpkeepPerYear(active);
                  const canAffordRevoke = state.worldPoints >= meta.revokeCost;
                  const positiveReaction = meta.revokeDevotionDelta > 0;

                  return (
                    <div
                      key={`${active.id}-${active.civId ?? 'global'}`}
                      className="obs-card flex flex-col justify-between gap-3 rounded-xl border-[#34d399]/40 p-4"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#34d399]/40 bg-[#121821] text-lg">
                              {meta.icon}
                            </span>
                            <div className="min-w-0">
                              <div className="font-display truncate text-sm font-semibold text-[#eef4fa]">
                                {meta.label}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                                {targetCiv ? (
                                  <span className="inline-flex items-center gap-1.5 rounded-md border border-[#2a384a] bg-[#121821] px-2 py-0.5 font-medium text-[#eef4fa]">
                                    <span
                                      className="h-2 w-2 rounded-full"
                                      style={{ backgroundColor: targetCiv.color }}
                                    />
                                    <span>{targetCiv.name}</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-md border border-[#67d4f1]/35 bg-[#67d4f1]/12 px-2 py-0.5 font-medium text-[#67d4f1]">
                                    <span>🌍</span>
                                    <span>Weltweit</span>
                                  </span>
                                )}
                                <span className="text-[#93a4b8] tabular-nums">
                                  seit Jahr {active.enactedYear}
                                </span>
                                <span className="font-display rounded-md border border-[#f87171]/35 bg-[#f87171]/12 px-1.5 py-0.5 font-semibold tabular-nums text-[#f87171]">
                                  −{upkeep.toFixed(1)} ⚡/J
                                </span>
                              </div>
                            </div>
                          </div>
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#34d399]/45 bg-[#34d399]/12 px-2 py-0.5 text-xs font-medium text-[#34d399]">
                            <Check className="h-3 w-3" />
                            Aktiv
                          </span>
                        </div>

                        <div className="space-y-1 rounded-lg border border-[#2a384a] bg-[#121821]/75 px-3 py-2 text-xs">
                          <div className="text-[#34d399]">✓ {meta.pros}</div>
                          <div className="text-[#f87171]">✕ {meta.cons}</div>
                        </div>

                        <div className="rounded-lg border border-[#2a384a]/80 bg-[#121821]/60 px-3 py-2 text-xs leading-snug text-[#93a4b8]">
                          <span className="font-medium text-[#eef4fa]">Bei Abwahl: </span>
                          <span
                            className={`font-semibold tabular-nums ${
                              positiveReaction ? 'text-[#34d399]' : 'text-[#f87171]'
                            }`}
                          >
                            {meta.revokeDevotionDelta > 0
                              ? `+${meta.revokeDevotionDelta} Zuneigung`
                              : `${meta.revokeDevotionDelta} Zuneigung`}
                          </span>
                          <span> · neue Zufalls-Fügung rückt nach.</span>
                        </div>
                      </div>

                      <div className="flex justify-end border-t border-[#2a384a]/70 pt-2.5">
                        <button
                          type="button"
                          onClick={() => handleRevoke(active.id, active.civId)}
                          disabled={!canAffordRevoke}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                            canAffordRevoke
                              ? 'border-[#f87171]/45 bg-[#f87171]/12 text-[#eef4fa] hover:border-[#f87171]/80 hover:bg-[#f87171]/22 cursor-pointer'
                              : 'border-[#2a384a] bg-[#121821]/60 text-[#93a4b8]/60 cursor-not-allowed'
                          }`}
                          title={
                            canAffordRevoke
                              ? `Fügung abwählen (${meta.revokeCost} ⚡) — schaltet sofort ein neues zufälliges Angebot frei`
                              : `Nicht genug Weltpunkte (${meta.revokeCost} ⚡ benötigt)`
                          }
                        >
                          <RotateCcw className="h-3.5 w-3.5 text-[#f87171]" />
                          <span>Abwählen</span>
                          <span className="font-display inline-flex items-center gap-0.5 rounded bg-[#0b0f14]/80 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-[#f5b942]">
                            {meta.revokeCost}
                            <Zap className="h-3 w-3" />
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Top Bar: Back to Active */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setView('active')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2a384a] bg-[#1a2330]/80 px-3 py-1.5 text-xs font-medium text-[#eef4fa] transition hover:border-[#67d4f1]/60 hover:text-[#67d4f1] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Zurück zu Aktiven Fügungen ({activeCount}/{maxSlots})</span>
            </button>

            <span className="text-xs text-[#93a4b8]">
              {availableOffersCount} von {MAX_OFFERED_DECREES} Angeboten verfügbar
            </span>
          </div>

          {/* Scope Selector */}
          <section className="space-y-2.5 border-t border-[#2a384a] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display flex items-center gap-2 text-sm font-semibold text-[#eef4fa]">
                <Globe className="h-4 w-4 text-[#67d4f1]" />
                <span>Geltungsbereich wählen</span>
              </h3>
              {!hasCivs && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#f5b942]/40 bg-[#f5b942]/12 px-2.5 py-1 text-xs font-medium text-[#f5b942]">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Platziere zuerst dein erstes Volk auf der Kugel.
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setScopeCivId(null)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  scopeCivId === null
                    ? 'border-[#67d4f1] bg-[#67d4f1]/15 text-[#eef4fa]'
                    : 'border-[#2a384a] bg-[#1a2330]/70 text-[#93a4b8] hover:border-[#67d4f1]/50 hover:text-[#eef4fa]'
                }`}
              >
                <span>🌍</span>
                <span>Weltweit (+25 % Unterhalt)</span>
              </button>

              {state.civilizations.map((civ) => {
                const selected = scopeCivId === civ.id;
                return (
                  <button
                    key={civ.id}
                    type="button"
                    onClick={() => setScopeCivId(civ.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      selected
                        ? 'border-[#67d4f1] bg-[#67d4f1]/15 text-[#eef4fa]'
                        : 'border-[#2a384a] bg-[#1a2330]/70 text-[#93a4b8] hover:border-[#67d4f1]/50 hover:text-[#eef4fa]'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: civ.color }}
                    />
                    <span>{civ.name}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 5-Slot Draft Pool Grid */}
          <section className="space-y-3 border-t border-[#2a384a] pt-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {offeredSlots.map((decreeId, slotIdx) => {
                if (decreeId === null) {
                  return (
                    <div
                      key={`empty-${slotIdx}`}
                      className="flex min-h-[11rem] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#2a384a] bg-[#121821]/50 p-4 text-center"
                    >
                      <span className="font-display text-xs font-semibold text-[#93a4b8]">
                        Platz {slotIdx + 1} · Aktiv im Einsatz
                      </span>
                      <p className="max-w-xs text-xs text-[#93a4b8]/85">
                        Bleibt frei, solange eine Fügung läuft. Nach Abwahl rückt sofort eine neue Zufalls-Fügung nach.
                      </p>
                    </div>
                  );
                }

                const decree = DECREE_BY_ID.get(decreeId);
                if (!decree) return null;
                const canAfford = state.worldPoints >= decree.cost;
                const canEnact = hasCivs && !slotsFull && canAfford;
                const upkeep =
                  decree.upkeepPerYear * (scopeCivId === null ? GLOBAL_DECREE_UPKEEP_MULT : 1);
                const cultureFit = selectedCiv
                  ? evaluateDecreeCultureFit(selectedCiv, decree)
                  : null;

                return (
                  <div
                    key={`${decree.id}-${slotIdx}`}
                    className="obs-card flex flex-col justify-between gap-3 rounded-xl p-4 transition hover:border-[#67d4f1]/50"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#2a384a] bg-[#121821] text-xl">
                            {decree.icon}
                          </span>
                          <div className="min-w-0">
                            <div className="font-display truncate text-sm font-semibold text-[#eef4fa]">
                              {decree.label}
                            </div>
                            <p className="mt-0.5 text-xs leading-snug text-[#93a4b8]">
                              {decree.summary}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <span
                            className={`font-display inline-flex items-center gap-0.5 rounded-lg border px-2 py-0.5 text-xs font-semibold tabular-nums ${
                              canAfford
                                ? 'border-[#f5b942]/45 bg-[#f5b942]/12 text-[#f5b942]'
                                : 'border-[#f87171]/45 bg-[#f87171]/12 text-[#f87171]'
                            }`}
                          >
                            {decree.cost}
                            <Zap className="h-3 w-3" />
                          </span>
                          <span className="font-display text-xs tabular-nums text-[#f87171]">
                            −{upkeep.toFixed(1)} ⚡/J
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1 rounded-lg border border-[#2a384a] bg-[#121821]/75 px-3 py-2 text-xs">
                        <div className="font-medium text-[#34d399]">✓ {decree.pros}</div>
                        <div className="font-medium text-[#f87171]">✕ {decree.cons}</div>
                      </div>

                      {selectedCiv && cultureFit !== null && (
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#93a4b8]">
                            Kultur-Resonanz ({selectedCiv.name}):
                          </span>
                          <span
                            className={`font-display font-semibold tabular-nums ${
                              cultureFit > 0
                                ? 'text-[#34d399]'
                                : cultureFit < 0
                                  ? 'text-[#f87171]'
                                  : 'text-[#eef4fa]'
                            }`}
                          >
                            {cultureFit > 0 ? `+${cultureFit}` : cultureFit} Zuneigung
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between border-t border-[#2a384a]/70 pt-2.5">
                      <span className="text-xs text-[#93a4b8] tabular-nums">
                        Abwahl: <span className="font-semibold text-[#f5b942]">{decree.revokeCost} ⚡</span>
                      </span>

                      <button
                        type="button"
                        onClick={() => handleEnact(decree.id)}
                        disabled={!canEnact}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                          canEnact
                            ? 'bg-[#67d4f1] text-[#0b0f14] hover:bg-[#8be0f7] cursor-pointer'
                            : 'border border-[#2a384a] bg-[#121821]/70 text-[#93a4b8]/60 cursor-not-allowed'
                        }`}
                      >
                        <span>Starten</span>
                        <span className="font-display tabular-nums">({decree.cost} ⚡)</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </ObservatoryDrawer>
  );
}
