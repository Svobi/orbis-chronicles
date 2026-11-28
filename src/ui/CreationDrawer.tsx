import { Clock, Globe, Lock, MapPin, Sparkles, Zap } from 'lucide-react';
import {
  CREATION_POWERS,
  CreationPowerCategory,
  CreationPowerDef,
  getCreationPowerCooldownRemaining,
  getCreationPowerCost,
} from '../sim/creationPowers';
import { EPOCH_NAMES } from '../sim/data/catalog';
import { WorldEngine } from '../sim/engine';
import { ObservatoryDrawer } from './ObservatoryDrawer';

export interface CreationDrawerProps {
  engine: WorldEngine;
  onClose: () => void;
  onStartPlacePower: (powerId: string) => void;
  onTriggerInstantPower: (powerId: string) => void;
}

const SECTIONS: {
  category: CreationPowerCategory;
  title: string;
  subtitle: string;
  accentClass: string;
}[] = [
  {
    category: 'world',
    title: 'Völker & Terraforming',
    subtitle: 'Forme Kontinente, fruchtbares Land und gründe neue Zivilisationen als Handelspartner.',
    accentClass: 'text-[#67d4f1]',
  },
  {
    category: 'landmarks',
    title: 'Wahrzeichen & Kosmos',
    subtitle: 'Erschaffe Pilgerstätten, heilenden Regen und kosmische Rohstoffkrater.',
    accentClass: 'text-[#34d399]',
  },
  {
    category: 'trials',
    title: 'Weltgeist-Prüfungen',
    subtitle: 'Fordere deine Zivilisationen mit Krisen heraus und gewinne sofort Weltpunkte ⚡.',
    accentClass: 'text-[#f5b942]',
  },
];

export function CreationDrawer({
  engine,
  onClose,
  onStartPlacePower,
  onTriggerInstantPower,
}: CreationDrawerProps) {
  const state = engine.state;
  const maxEpoch =
    state.civilizations.length > 0
      ? Math.max(...state.civilizations.map((c) => c.epoch))
      : 1;
  const maxEpochName = EPOCH_NAMES[maxEpoch - 1] ?? `Epoche ${maxEpoch}`;
  const worldPoints = state.worldPoints;
  const isHomeBody = state.activeBodyId === 'home';

  const headerExtra = (
    <div className="flex items-center gap-2">
      <span className="font-display inline-flex items-center gap-1.5 rounded-lg border border-[#67d4f1]/40 bg-[#67d4f1]/12 px-2.5 py-1 text-xs font-semibold tabular-nums text-[#67d4f1]">
        <span>Epoche {maxEpoch}</span>
        <span className="hidden sm:inline font-normal text-[#93a4b8]">· {maxEpochName}</span>
      </span>
      <span className="font-display inline-flex items-center gap-1 rounded-lg border border-[#f5b942]/40 bg-[#f5b942]/12 px-2.5 py-1 text-xs font-semibold tabular-nums text-[#f5b942]">
        <Zap className="h-3.5 w-3.5" />
        <span>{Math.floor(worldPoints)}</span>
      </span>
    </div>
  );

  const renderPowerCard = (power: CreationPowerDef) => {
    const cost = getCreationPowerCost(power, state);
    const cooldownRemaining = getCreationPowerCooldownRemaining(power, state);
    const isEpochLocked = maxEpoch < power.minEpoch;
    const isTrial = Boolean(power.rewardPoints && power.rewardPoints > 0);
    const canAfford = isTrial || worldPoints >= cost;
    const needsCivForTrial = isTrial && state.civilizations.length === 0;
    const isCoolingDown = cooldownRemaining > 0;
    const disabled = isEpochLocked || isCoolingDown || !canAfford || needsCivForTrial;

    return (
      <article
        key={power.id}
        className={`obs-card flex flex-col justify-between gap-3.5 rounded-xl p-4 transition ${
          isEpochLocked
            ? 'border-[#2a384a]/60 bg-[#121821]/60 opacity-75'
            : isTrial
              ? 'border-[#f87171]/35 hover:border-[#f87171]/60'
              : 'border-[#2a384a] hover:border-[#67d4f1]/45'
        }`}
      >
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border text-xl ${
                  isTrial
                    ? 'border-[#f87171]/40 bg-[#f87171]/10'
                    : 'border-[#2a384a] bg-[#121821]'
                }`}
              >
                {power.icon}
              </div>
              <div className="min-w-0">
                <h4 className="font-display truncate text-sm font-semibold text-[#eef4fa]">
                  {power.label}
                </h4>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                  {isTrial ? (
                    <span className="font-display inline-flex items-center gap-1 rounded-md border border-[#34d399]/45 bg-[#34d399]/15 px-2 py-0.5 font-semibold tabular-nums text-[#34d399]">
                      <Zap className="h-3 w-3" />
                      <span>+{power.rewardPoints} ⚡</span>
                    </span>
                  ) : (
                    <span
                      className={`font-display inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold tabular-nums ${
                        canAfford
                          ? 'border-[#f5b942]/45 bg-[#f5b942]/15 text-[#f5b942]'
                          : 'border-[#f87171]/45 bg-[#f87171]/15 text-[#f87171]'
                      }`}
                    >
                      <Zap className="h-3 w-3" />
                      <span>{cost} ⚡</span>
                    </span>
                  )}

                  {power.scalesWithCivCount && (
                    <span className="rounded-md border border-[#2a384a] bg-[#121821] px-2 py-0.5 text-xs text-[#93a4b8] tabular-nums">
                      Völker: {state.civilizations.length}
                    </span>
                  )}

                  {isEpochLocked && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-[#2a384a] bg-[#121821] px-2 py-0.5 text-xs font-medium text-[#93a4b8] tabular-nums">
                      <Lock className="h-3 w-3" />
                      <span>Ab Epoche {power.minEpoch}</span>
                    </span>
                  )}

                  {isCoolingDown && (
                    <span className="font-display inline-flex items-center gap-1 rounded-md border border-[#67d4f1]/40 bg-[#67d4f1]/12 px-2 py-0.5 text-xs font-medium tabular-nums text-[#67d4f1]">
                      <Clock className="h-3 w-3" />
                      <span>in {cooldownRemaining} J.</span>
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-[#93a4b8]">{power.desc}</p>
        </div>

        <div className="pt-1">
          {power.usageMode === 'place_on_globe' ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onStartPlacePower(power.id)}
              className={`flex w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                disabled
                  ? 'border-[#2a384a] bg-[#121821]/70 text-[#93a4b8] cursor-not-allowed'
                  : 'border-[#67d4f1]/55 bg-[#67d4f1]/16 text-[#eef4fa] hover:border-[#67d4f1] hover:bg-[#67d4f1]/26 cursor-pointer'
              }`}
            >
              <MapPin className="h-3.5 w-3.5 text-[#67d4f1]" />
              <span>
                {isEpochLocked
                  ? `Ab Epoche ${power.minEpoch}`
                  : isCoolingDown
                    ? `Bereit in ${cooldownRemaining} J.`
                    : !canAfford
                      ? `Zu wenig ⚡ (${cost} benötigt)`
                      : 'Auf der Kugel platzieren'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onTriggerInstantPower(power.id)}
              className={`flex w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                disabled
                  ? 'border-[#2a384a] bg-[#121821]/70 text-[#93a4b8] cursor-not-allowed'
                  : isTrial
                    ? 'border-[#f87171]/55 bg-[#f87171]/16 text-[#eef4fa] hover:border-[#f87171] hover:bg-[#f87171]/26 cursor-pointer'
                    : 'border-[#34d399]/55 bg-[#34d399]/16 text-[#eef4fa] hover:border-[#34d399] hover:bg-[#34d399]/26 cursor-pointer'
              }`}
            >
              <Zap className={`h-3.5 w-3.5 ${isTrial ? 'text-[#f87171]' : 'text-[#34d399]'}`} />
              <span>
                {isEpochLocked
                  ? `Ab Epoche ${power.minEpoch}`
                  : isCoolingDown
                    ? `Bereit in ${cooldownRemaining} J.`
                    : needsCivForTrial
                      ? 'Zuerst ein Volk gründen'
                      : !canAfford
                        ? `Zu wenig ⚡ (${cost} benötigt)`
                        : 'Sofort auslösen'}
              </span>
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <ObservatoryDrawer
      title="Schöpfungskräfte des Weltgeists"
      subtitle="Direkte Eingriffe in Planet, Klima, Wahrzeichen & Prüfungen — unabhängig von den Gebeten deiner Völker."
      icon={<Sparkles className="h-5 w-5 text-[#67d4f1]" />}
      headerExtra={headerExtra}
      maxWidthClass="max-w-4xl"
      onClose={onClose}
    >
      <div className="space-y-6">
        {!isHomeBody && (
          <div className="flex items-center gap-2.5 rounded-xl border border-[#67d4f1]/40 bg-[#67d4f1]/10 px-4 py-2.5 text-xs text-[#eef4fa]">
            <Globe className="h-4 w-4 shrink-0 text-[#67d4f1]" />
            <span>
              Hinweis: Die meisten Schöpfungskräfte wirken auf dem Startplaneten — nur 🔄 Quelle / Ader erneuern wirkt überall (auch auf dem Mond).
            </span>
          </div>
        )}

        {SECTIONS.map((sec) => {
          const items = CREATION_POWERS.filter((p) => p.category === sec.category);
          return (
            <section key={sec.category} className="space-y-3">
              <div className="border-b border-[#2a384a] pb-2">
                <h3 className={`font-display text-sm font-semibold ${sec.accentClass}`}>
                  {sec.title}
                </h3>
                <p className="mt-0.5 text-xs text-[#93a4b8]">{sec.subtitle}</p>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {items.map(renderPowerCard)}
              </div>
            </section>
          );
        })}
      </div>
    </ObservatoryDrawer>
  );
}
