import { useState } from 'react';
import {
  XENO_ACTION_META,
  XENO_STATUS_META,
  XenoDiplomacyAction,
  findXenoRelation,
  getCivFleetStrength,
} from '../sim/alienPowers';
import { GOOD_BY_ID } from '../sim/data/economyCatalog';
import { AlienPower, Civilization, GoodId, WorldState } from '../sim/types';
import { ObservatoryDrawer } from './ObservatoryDrawer';

export interface XenoDiplomacyDrawerProps {
  world: WorldState;
  onClose: () => void;
  onDiplomacy: (civId: number, alienId: number, action: XenoDiplomacyAction) => void;
  onOpenGalaxyMap?: () => void;
}

const ACTIONS: XenoDiplomacyAction[] = ['gift_goods', 'cultural_exchange', 'peace_accord'];

function GoodChips({ goods, tone }: { goods: GoodId[]; tone: 'want' | 'offer' }) {
  const cls =
    tone === 'want'
      ? 'border-[#f5b942]/40 bg-[#f5b942]/10 text-[#eef4fa]'
      : 'border-[#34d399]/40 bg-[#34d399]/10 text-[#eef4fa]';
  return (
    <span className="flex flex-wrap gap-1.5">
      {goods.map((id) => {
        const meta = GOOD_BY_ID.get(id);
        return (
          <span key={id} title={meta?.label ?? id} className={`rounded-md border px-1.5 py-0.5 text-xs ${cls}`}>
            {meta?.icon ?? '📦'} {meta?.label ?? id}
          </span>
        );
      })}
    </span>
  );
}

/** Relationship bar −100..+100 with the neutral point in the middle. */
function RelationBar({ score, color }: { score: number; color: string }) {
  const pct = Math.abs(score) / 2;
  return (
    <div className="relative h-2 w-full overflow-hidden rounded-full bg-[#0b0f14]">
      <div className="absolute inset-y-0 left-1/2 w-px bg-[#2a384a]" />
      <div
        className="absolute inset-y-0 rounded-full"
        style={{ backgroundColor: color, width: `${pct}%`, left: score >= 0 ? '50%' : `${50 - pct}%` }}
      />
    </div>
  );
}

function AlienCard({
  world,
  alien,
  civ,
  onDiplomacy,
}: {
  world: WorldState;
  alien: AlienPower;
  civ: Civilization | null;
  onDiplomacy: XenoDiplomacyDrawerProps['onDiplomacy'];
}) {
  const system = world.starSystems.find((s) => s.id === alien.homeSystemId);
  const known = system?.discovered || alien.contactedByCivIds.length > 0;

  if (!known) {
    return (
      <li className="obs-card rounded-xl border-dashed p-4 opacity-80">
        <div className="font-display flex items-center gap-2 text-sm font-semibold text-[#93a4b8]">
          <span className="text-lg leading-none">📡</span> ??? Unbekanntes Tiefraum-Signal
        </div>
        <p className="mt-2 text-xs text-[#93a4b8]">
          Ein schwaches, rhythmisches Signal aus ~{system ? Math.round(system.distanceLy) : '?'} Lichtjahren Entfernung. Das
          Sternsystem ist noch unentdeckt — Tiefraum-Scans ab Epoche 8 oder das 📡 Erstkontakt-Signal lüften das Geheimnis.
        </p>
        <div className="mt-3 h-2 w-full rounded-full bg-[#0b0f14]" />
      </li>
    );
  }

  const contacted = civ !== null && alien.contactedByCivIds.includes(civ.id);
  const rel = civ ? findXenoRelation(world, civ.id, alien.id) : null;
  const status = rel ? XENO_STATUS_META[rel.status] : null;
  const civFleet = civ ? getCivFleetStrength(world, civ) : 0;

  return (
    <li className="obs-card rounded-xl p-4" style={{ borderColor: `${alien.color}55` }}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-display flex items-center gap-2 text-sm font-semibold text-[#eef4fa]">
            <span className="text-lg leading-none">{alien.icon}</span>
            <span className="truncate" style={{ color: alien.color }}>
              {alien.name}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[#93a4b8]">
            {system?.name ?? alien.homeSystemId} · <span className="font-display tabular-nums">{system?.distanceLy ?? '?'}</span> Lj ·
            Tech <span className="font-display tabular-nums">{alien.techLevel}</span>
          </p>
        </div>
        {status && (
          <span
            className="shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold"
            style={{ color: status.color, borderColor: `${status.color}80`, backgroundColor: `${status.color}1f` }}
          >
            {status.label}
          </span>
        )}
      </div>

      <p className="mt-2 text-xs text-[#eef4fa]/85">{alien.description}</p>

      {contacted && rel && status ? (
        <div className="mt-3 space-y-1">
          <div className="flex items-center justify-between text-xs text-[#93a4b8]">
            <span>Beziehung</span>
            <span className="font-display tabular-nums text-[#eef4fa]">
              {rel.score > 0 ? '+' : ''}
              {rel.score}
            </span>
          </div>
          <RelationBar score={rel.score} color={status.color} />
          <div className="flex justify-between text-xs text-[#93a4b8]">
            <span>Feindselig</span>
            <span>Neutral</span>
            <span>Bündnis</span>
          </div>
        </div>
      ) : (
        <p className="mt-3 rounded-lg border border-[#2a384a] bg-[#0b0f14]/60 px-2.5 py-2 text-xs text-[#93a4b8]">
          {civ ? `${civ.name} hatte noch keinen Kontakt.` : 'Noch kein Volk hatte Kontakt.'} Eine 🛰️ Gesandtschaft per 🌌
          Sprungantrieb (Sprung-Kern, Xeno-Antrieb & Xeno-Technologie ≥ 55 %) stellt den Erstkontakt her.
        </p>
      )}

      <div className="mt-3 space-y-2 text-xs">
        <div>
          <div className="mb-1 text-[#93a4b8]">Begehrt</div>
          <GoodChips goods={alien.wants} tone="want" />
        </div>
        <div>
          <div className="mb-1 text-[#93a4b8]">Bietet</div>
          <GoodChips goods={alien.offers} tone="offer" />
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[#93a4b8]">
          <span>
            Handel: <span className="font-display tabular-nums text-[#eef4fa]">{rel?.tradesCount ?? 0}</span>
            <span className="text-[#93a4b8]"> (gesamt {alien.tradeCount})</span>
          </span>
          <span>
            Flotte: <span className="font-display tabular-nums text-[#eef4fa]">{alien.fleetStrength}</span>
            {civ && (
              <span>
                {' '}
                vs. <span className="font-display tabular-nums text-[#67d4f1]">{civFleet}</span>
              </span>
            )}
          </span>
          {rel && rel.skirmishesCount > 0 && (
            <span className="text-[#f87171]">
              Gefechte: <span className="font-display tabular-nums">{rel.skirmishesCount}</span>
            </span>
          )}
        </div>
      </div>

      {contacted && civ && rel && (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-[#2a384a] pt-3">
          {ACTIONS.map((action) => {
            const meta = XENO_ACTION_META[action];
            const needless = action === 'peace_accord' && rel.score >= 10;
            const tooPoor = world.worldPoints < meta.cost;
            const disabled = needless || tooPoor;
            const tone =
              action === 'peace_accord'
                ? 'border-[#34d399]/50 bg-[#34d399]/12 text-[#34d399] hover:bg-[#34d399]/22'
                : 'border-[#67d4f1]/50 bg-[#67d4f1]/12 text-[#67d4f1] hover:bg-[#67d4f1]/22';
            return (
              <button
                key={action}
                type="button"
                disabled={disabled}
                onClick={() => onDiplomacy(civ.id, alien.id, action)}
                title={needless ? 'Bereits in Frieden' : tooPoor ? `Benötigt ${meta.cost} ⚡` : meta.desc}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                  disabled ? 'cursor-not-allowed border-[#2a384a] bg-[#121821] text-[#93a4b8]/60' : `cursor-pointer ${tone}`
                }`}
              >
                <span>{meta.icon}</span>
                <span>{meta.label}</span>
                <span className="font-display tabular-nums text-[#f5b942]">{meta.cost} ⚡</span>
              </button>
            );
          })}
        </div>
      )}
    </li>
  );
}

/**
 * 👽 Xeno-Diplomatie: the four living alien powers (undiscovered ones as redacted deep-space signals),
 * relationship bars, wants & offers, trade counts, the Friedliche-Galaxie indicator and the player's
 * diplomatic gestures per civilization.
 */
export function XenoDiplomacyDrawer({ world, onClose, onDiplomacy, onOpenGalaxyMap }: XenoDiplomacyDrawerProps) {
  const civs = [...world.civilizations].sort((a, b) => b.epoch - a.epoch);
  const [selectedCivId, setSelectedCivId] = useState<number | null>(civs[0]?.id ?? null);
  const civ = civs.find((c) => c.id === selectedCivId) ?? civs[0] ?? null;
  const contactedCount = world.alienPowers.filter((a) => a.contactedByCivIds.length > 0).length;

  return (
    <ObservatoryDrawer
      title="Xeno-Diplomatie"
      subtitle={`${contactedCount}/${world.alienPowers.length} Alien-Mächte kontaktiert · Erstkontakt, Handel & Gesten`}
      icon="👽"
      maxWidthClass="max-w-5xl"
      onClose={onClose}
      headerExtra={
        <div className="flex items-center gap-2">
          <span
            className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
              world.peacefulGalaxy
                ? 'border-[#34d399]/50 bg-[#34d399]/12 text-[#34d399]'
                : 'border-[#f5b942]/45 bg-[#f5b942]/10 text-[#f5b942]'
            }`}
            title="Umschaltbar in den Einstellungen"
          >
            {world.peacefulGalaxy ? '🕊️ Friedliche Galaxie' : '⚔️ Konflikte möglich'}
          </span>
          {onOpenGalaxyMap && (
            <button
              type="button"
              onClick={onOpenGalaxyMap}
              className="rounded-lg border border-[#67d4f1]/50 bg-[#67d4f1]/12 px-2.5 py-1 text-xs font-semibold text-[#67d4f1] transition hover:bg-[#67d4f1]/22 cursor-pointer"
            >
              🌌 Galaxie
            </button>
          )}
        </div>
      }
      footer={
        <p className="text-xs text-[#93a4b8]">
          Erstkontakt geschieht autonom, sobald ein Sprungschiff ein Alien-System erreicht. Handel ist physisch: Waren werden
          erst bei Ankunft getauscht. ✨ Fremdwelt-Kostbarkeiten heben Kultur & Prestige.
        </p>
      }
    >
      <div className="space-y-4">
        {civs.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-[#93a4b8]">Volk:</span>
            {civs.map((c) => {
              const active = c.id === civ?.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCivId(c.id)}
                  aria-pressed={active}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                    active
                      ? 'border-[#67d4f1]/60 bg-[#67d4f1]/15 text-[#eef4fa]'
                      : 'border-[#2a384a] bg-[#1a2330]/70 text-[#93a4b8] hover:text-[#eef4fa]'
                  }`}
                >
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: c.color }} />
                  {c.name}
                  <span className="font-display tabular-nums text-[#93a4b8]">Ep. {c.epoch}</span>
                </button>
              );
            })}
            <span className="ml-auto text-xs text-[#93a4b8]">
              Weltpunkte: <span className="font-display tabular-nums text-[#f5b942]">{Math.floor(world.worldPoints)} ⚡</span>
            </span>
          </div>
        )}
        <ul className="grid gap-3 md:grid-cols-2">
          {world.alienPowers.map((alien) => (
            <AlienCard key={alien.id} world={world} alien={alien} civ={civ} onDiplomacy={onDiplomacy} />
          ))}
        </ul>
      </div>
    </ObservatoryDrawer>
  );
}
