import { useEffect, useRef } from 'react';
import { ChevronRight, Navigation, Sparkles, Zap } from 'lucide-react';
import { Civilization, DilemmaEvent } from '../sim/types';

export interface EventModalProps {
  dilemma: DilemmaEvent;
  civ: Civilization | null;
  otherCiv: Civilization | null;
  worldPoints: number;
  onResolve: (choiceId: string) => void;
  onFocusTile?: (tileId: number) => void;
}

export function EventModal({
  dilemma,
  civ,
  otherCiv,
  worldPoints,
  onResolve,
  onFocusTile,
}: EventModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialogRef.current?.focus();
  }, [dilemma.id]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#06090e]/75 p-4 backdrop-blur-[3px]">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="event-modal-title"
        tabIndex={-1}
        className="obs-panel-strong obs-reticle flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border-[#f5b942]/45 text-[#eef4fa] outline-none"
      >
        {/* Header & Dilemma Story */}
        <header className="shrink-0 space-y-4 border-b border-[#2a384a] bg-[#121821]/90 px-6 py-5">
          <div className="flex items-start gap-4">
            <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-xl border border-[#f5b942]/45 bg-[#1a2330] text-3xl">
              {dilemma.icon}
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-display flex flex-wrap items-center gap-2 text-xs font-semibold text-[#f5b942]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Schicksals-Ereignis · Jahr {dilemma.year}</span>
              </div>

              <h2
                id="event-modal-title"
                className="font-display mt-1 text-xl font-semibold tracking-tight text-[#eef4fa]"
              >
                {dilemma.title}
              </h2>

              {/* Optional Civ Badges & Focus Button */}
              {(civ || otherCiv || dilemma.tileId !== undefined) && (
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {civ && (
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-[#2a384a] bg-[#1a2330] px-2.5 py-0.5 text-xs font-semibold text-[#eef4fa]">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: civ.color }}
                      />
                      <span>{civ.name}</span>
                    </span>
                  )}
                  {otherCiv && (
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-[#2a384a] bg-[#1a2330] px-2.5 py-0.5 text-xs font-semibold text-[#eef4fa]">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: otherCiv.color }}
                      />
                      <span>{otherCiv.name}</span>
                    </span>
                  )}
                  {dilemma.tileId !== undefined && onFocusTile && (
                    <button
                      type="button"
                      onClick={() => onFocusTile(dilemma.tileId!)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#67d4f1]/50 bg-[#67d4f1]/15 px-2.5 py-0.5 text-xs font-semibold text-[#eef4fa] transition hover:border-[#67d4f1] hover:bg-[#67d4f1]/25 cursor-pointer"
                    >
                      <Navigation className="h-3.5 w-3.5 text-[#67d4f1]" />
                      <span>Ort zeigen</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          <p className="obs-card rounded-xl px-4 py-3.5 text-sm leading-relaxed text-[#eef4fa]">
            {dilemma.body}
          </p>
        </header>

        {/* Choices */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-6">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[#eef4fa]">
              Wähle deine Antwort als Weltgeist
            </h3>
            <span className="font-display inline-flex items-center gap-1 rounded-md border border-[#f5b942]/40 bg-[#f5b942]/12 px-2 py-0.5 text-xs font-semibold tabular-nums text-[#f5b942]">
              <Zap className="h-3 w-3" />
              <span>{Math.floor(worldPoints)}</span>
            </span>
          </div>

          <div className="space-y-2.5">
            {dilemma.choices.map((choice) => {
              const cost = choice.costPoints ?? 0;
              const canAfford = worldPoints >= cost;

              return (
                <button
                  key={choice.id}
                  type="button"
                  disabled={!canAfford}
                  onClick={() => onResolve(choice.id)}
                  className={`obs-card group flex w-full items-center justify-between gap-4 rounded-xl px-4 py-3.5 text-left transition ${
                    canAfford
                      ? 'border-[#2a384a] hover:border-[#67d4f1] hover:bg-[#1a2330] cursor-pointer'
                      : 'border-[#2a384a]/60 opacity-55 cursor-not-allowed'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-semibold text-[#eef4fa] group-hover:text-[#67d4f1]">
                        {choice.label}
                      </span>
                      {cost > 0 && (
                        <span
                          className={`font-display inline-flex items-center gap-0.5 rounded-md border px-2 py-0.5 text-xs font-semibold tabular-nums ${
                            canAfford
                              ? 'border-[#f5b942]/45 bg-[#f5b942]/15 text-[#f5b942]'
                              : 'border-[#f87171]/45 bg-[#f87171]/15 text-[#f87171]'
                          }`}
                        >
                          {cost}
                          <Zap className="h-3 w-3" />
                        </span>
                      )}
                    </div>
                    <p className="text-xs leading-relaxed text-[#93a4b8]">{choice.desc}</p>
                    <div className="inline-block rounded-md border border-[#34d399]/30 bg-[#34d399]/10 px-2 py-0.5 text-xs font-medium text-[#34d399]">
                      {choice.effectHint}
                    </div>
                  </div>

                  <ChevronRight className="h-4 w-4 shrink-0 text-[#93a4b8] transition-transform group-hover:translate-x-0.5 group-hover:text-[#67d4f1]" />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
