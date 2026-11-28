import { useState } from 'react';
import { Compass, Rocket, Sparkles } from 'lucide-react';
import { OBSERVATORY_SCAN_ORDER } from '../sim/celestial';
import { COLONY_BUILDING_META, COLONY_TIER_META } from '../sim/colonies';
import { GOOD_BY_ID } from '../sim/data/economyCatalog';
import { MEGAPROJECT_CATALOG, TRANSCENDENCE_PATH_META, isMegaprojectCompleted } from '../sim/megaprojects';
import { DRIVE_META, MISSION_KIND_META, getMissionProgress, getYearFraction } from '../sim/missions';
import { isTerraformableExoplanet } from '../sim/terraform';
import { XENO_FRAGMENT_META } from '../sim/xeno';
import { GoodId, GoodsStock, OffworldColony, ShipMission, WorldState } from '../sim/types';
import { ObservatoryDrawer } from './ObservatoryDrawer';

export interface MissionDrawerProps {
  world: WorldState;
  onClose: () => void;
  /** Switches the viewport to the colony's body and flies the camera to its tile. */
  onFlyToColony: (colony: OffworldColony) => void;
}

function bodyName(world: WorldState, bodyId: string): string {
  if (bodyId === 'home') return world.planetName;
  return world.celestialBodies.find((b) => b.id === bodyId)?.name ?? bodyId;
}

function CargoList({ cargo }: { cargo: GoodsStock }) {
  const entries = Object.entries(cargo).filter(([, v]) => (v ?? 0) > 0);
  if (entries.length === 0) return <span className="text-[#93a4b8]">keine Fracht</span>;
  return (
    <span className="flex flex-wrap gap-1.5">
      {entries.map(([id, v]) => {
        const meta = GOOD_BY_ID.get(id as GoodId);
        return (
          <span
            key={id}
            title={meta?.label ?? id}
            className="font-display rounded-md border border-[#2a384a] bg-[#121821] px-2 py-0.5 text-xs tabular-nums text-[#eef4fa]"
          >
            {meta?.icon ?? '📦'} {Math.round(v ?? 0)}
          </span>
        );
      })}
    </span>
  );
}

function MissionRow({ world, mission }: { world: WorldState; mission: ShipMission }) {
  const civ = world.civilizations.find((c) => c.id === mission.civId);
  const meta = MISSION_KIND_META[mission.kind];
  const progress = getMissionProgress(world, mission);
  const etaYears = Math.max(0, mission.arrivalYear - getYearFraction(world));
  const statusBadge =
    mission.status === 'en_route'
      ? { label: 'Im Flug', cls: 'border-[#67d4f1]/50 bg-[#67d4f1]/15 text-[#67d4f1]' }
      : mission.status === 'arrived'
        ? { label: 'Angekommen', cls: 'border-[#34d399]/50 bg-[#34d399]/15 text-[#34d399]' }
        : { label: '💥 Fehlstart', cls: 'border-[#f87171]/55 bg-[#f87171]/15 text-[#f87171]' };

  return (
    <li className="obs-card rounded-xl p-3.5">
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <div className="font-display flex items-center gap-1.5 text-sm font-semibold text-[#eef4fa]">
            <span>{meta.icon}</span>
            <span className="truncate">„{mission.name}“</span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#93a4b8]">
            <span className="font-medium" style={{ color: civ?.color ?? '#eef4fa' }}>
              {civ?.name ?? 'Unbekanntes Volk'}
            </span>
            <span>·</span>
            <span>{meta.label}</span>
            <span>·</span>
            <span
              className={
                mission.drive === 'fusion' || mission.drive === 'warp' || mission.drive === 'gate'
                  ? 'font-medium text-[#67d4f1]'
                  : 'text-[#f5b942]'
              }
            >
              {DRIVE_META[mission.drive ?? 'chemical'].icon} {DRIVE_META[mission.drive ?? 'chemical'].label}
            </span>
            <span>·</span>
            <span className="text-[#eef4fa]">
              {bodyName(world, mission.fromBodyId)} → {bodyName(world, mission.toBodyId)}
            </span>
          </div>
        </div>
        <span
          className={`font-display shrink-0 rounded-md border px-2 py-0.5 text-xs font-semibold ${statusBadge.cls}`}
        >
          {statusBadge.label}
        </span>
      </div>

      {mission.status === 'en_route' && (
        <div className="mt-3 space-y-1.5 rounded-lg border border-[#2a384a] bg-[#121821]/75 p-2.5">
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#1a2330]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#67d4f1] to-[#34d399] transition-all"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
          <div className="font-display flex justify-between text-xs tabular-nums text-[#93a4b8]">
            <span className="font-semibold text-[#67d4f1]">
              {DRIVE_META[mission.drive ?? 'chemical'].icon} {Math.round(progress * 100)} %
            </span>
            <span>Ankunft in ~{(etaYears * 12).toFixed(1)} Monaten</span>
          </div>
        </div>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-[#eef4fa]">
        <span className="text-[#93a4b8]">Fracht:</span>
        <CargoList cargo={mission.cargo} />
        {mission.crew > 0 && (
          <span className="font-display tabular-nums text-[#93a4b8]">
            · 🧑‍🚀 {mission.crew} Crew
          </span>
        )}
      </div>
      {mission.note && (
        <p className="mt-1.5 text-xs italic text-[#93a4b8]">{mission.note}</p>
      )}
      <div className="font-display mt-1.5 text-xs tabular-nums text-[#93a4b8]">
        Start: Jahr {Math.floor(mission.launchYear)}
      </div>
    </li>
  );
}

export function MissionDrawer({ world, onClose, onFlyToColony }: MissionDrawerProps) {
  const [tab, setTab] = useState<'colonies' | 'megaprojects'>('colonies');
  const active = world.missions.filter((m) => m.status === 'en_route');
  const recent = world.missions.filter((m) => m.status !== 'en_route').slice(-10).reverse();
  const failures = world.missions.filter((m) => m.status === 'failed').length;
  const scanTargets = OBSERVATORY_SCAN_ORDER.map((id) => world.celestialBodies.find((b) => b.id === id)).filter(
    (b) => b !== undefined,
  );
  const nextScan = scanTargets.find((b) => !b.discovered);
  const completedMegaCount = world.megaprojects.filter((m) => m.completedYear !== null).length;
  const terraformTargets = world.celestialBodies.filter((b) => b.discovered && isTerraformableExoplanet(b));
  const mirrorReady = isMegaprojectCompleted(world, 'terraform_mirror');

  const headerExtra = (
    <span
      className={`font-display rounded-lg border px-2.5 py-1 text-xs font-semibold tabular-nums ${
        active.length > 0
          ? 'border-[#34d399]/45 bg-[#34d399]/12 text-[#34d399]'
          : 'border-[#2a384a] bg-[#1a2330] text-[#93a4b8]'
      }`}
    >
      {active.length} aktiv im Orbit
    </span>
  );

  return (
    <ObservatoryDrawer
      title="Raumfahrt & Kolonien"
      subtitle={`${active.length} im Flug · ${world.colonies.length} Kolonien · ${completedMegaCount}/4 Megaprojekte`}
      icon={<Rocket className="h-5 w-5 text-[#67d4f1]" />}
      headerExtra={headerExtra}
      maxWidthClass="max-w-4xl"
      onClose={onClose}
    >
      <div className="space-y-5">
        {/* Transcendence Celebration Banner */}
        {world.transcendence && (
          <div className="obs-card flex items-start gap-3 rounded-xl border-[#f5b942]/60 bg-gradient-to-r from-[#f5b942]/12 via-[#1a2330] to-[#67d4f1]/12 p-4">
            <span className="text-2xl leading-none">
              {TRANSCENDENCE_PATH_META[world.transcendence.path].icon}
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-display flex items-center gap-1.5 text-sm font-semibold text-[#f5b942]">
                  <Sparkles className="h-4 w-4" />
                  <span>Transzendenz erreicht · {world.transcendence.title}</span>
                </span>
                <span className="font-display rounded-md border border-[#34d399]/50 bg-[#34d399]/15 px-2 py-0.5 text-xs font-semibold tabular-nums text-[#34d399]">
                  Epoche 10 · Jahr {world.transcendence.year}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[#eef4fa]">
                <strong className="font-semibold">{world.transcendence.civName}</strong>: {world.transcendence.summary}
              </p>
            </div>
          </div>
        )}

        {/* Section Tabs */}
        <nav aria-label="Raumfahrt-Bereiche" className="flex gap-2 border-b border-[#2a384a] pb-2">
          <button
            type="button"
            onClick={() => setTab('colonies')}
            className={`font-display rounded-lg border px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
              tab === 'colonies'
                ? 'border-[#67d4f1]/70 bg-[#67d4f1]/15 text-[#eef4fa]'
                : 'border-transparent text-[#93a4b8] hover:border-[#2a384a] hover:bg-[#1a2330]/70 hover:text-[#eef4fa]'
            }`}
          >
            🚀 Kolonien & Missionen ({failures} Fehlstarts)
          </button>
          <button
            type="button"
            onClick={() => setTab('megaprojects')}
            className={`font-display rounded-lg border px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
              tab === 'megaprojects'
                ? 'border-[#67d4f1]/70 bg-[#67d4f1]/15 text-[#eef4fa]'
                : 'border-transparent text-[#93a4b8] hover:border-[#2a384a] hover:bg-[#1a2330]/70 hover:text-[#eef4fa]'
            }`}
          >
            🌌 Megaprojekte & Terraforming ({completedMegaCount}/4)
          </button>
        </nav>

        {tab === 'megaprojects' ? (
          <div className="space-y-6">
            {/* 4 Galactic Megaprojects */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-[#eef4fa]">
                  🌌 Galaktische Megaprojekte (ab Epoche 9)
                </h3>
                <span className="font-display text-xs tabular-nums text-[#93a4b8]">
                  {completedMegaCount} / {MEGAPROJECT_CATALOG.length} vollendet
                </span>
              </div>
              <ul className="grid gap-3 sm:grid-cols-2">
                {MEGAPROJECT_CATALOG.map((def) => {
                  const stateProj = world.megaprojects.find((m) => m.id === def.id);
                  const pct = stateProj?.progress ?? 0;
                  const done = stateProj?.completedYear !== null && stateProj?.completedYear !== undefined;
                  const contributors = (stateProj?.contributorCivIds ?? [])
                    .map((id) => world.civilizations.find((c) => c.id === id))
                    .filter((c) => c !== undefined);

                  return (
                    <li key={def.id} className="obs-card flex flex-col justify-between gap-3 rounded-xl p-4">
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-display flex items-center gap-1.5 text-sm font-semibold text-[#eef4fa]">
                              <span>{def.icon}</span>
                              <span className="truncate">{def.label}</span>
                            </div>
                            <p className="mt-0.5 text-xs leading-snug text-[#93a4b8]">{def.shortDesc}</p>
                          </div>
                          <span
                            className={`font-display shrink-0 rounded-md border px-2 py-0.5 text-xs font-semibold tabular-nums ${
                              done
                                ? 'border-[#34d399]/50 bg-[#34d399]/15 text-[#34d399]'
                                : pct > 0
                                  ? 'border-[#67d4f1]/50 bg-[#67d4f1]/15 text-[#67d4f1]'
                                  : 'border-[#2a384a] bg-[#121821] text-[#93a4b8]'
                            }`}
                          >
                            {done ? `✓ J. ${stateProj.completedYear}` : pct > 0 ? `${Math.round(pct)} %` : 'Ep. 9+'}
                          </span>
                        </div>

                        <div className="h-2 w-full overflow-hidden rounded-full bg-[#121821]">
                          <div
                            className={`h-full rounded-full transition-all ${
                              done ? 'bg-[#34d399]' : 'bg-gradient-to-r from-[#f5b942] to-[#67d4f1]'
                            }`}
                            style={{ width: `${Math.round(pct)}%` }}
                          />
                        </div>

                        <div className="flex flex-wrap gap-1.5 text-xs">
                          {Object.entries(def.inputs).map(([gId, amt]) => {
                            const gMeta = GOOD_BY_ID.get(gId as GoodId);
                            return (
                              <span
                                key={gId}
                                title={gMeta?.label ?? gId}
                                className="font-display rounded-md border border-[#2a384a] bg-[#121821] px-2 py-0.5 tabular-nums text-[#eef4fa]"
                              >
                                {gMeta?.icon ?? '📦'} {amt} {gMeta?.label ?? gId}
                              </span>
                            );
                          })}
                        </div>

                        <p className="text-xs font-medium text-[#67d4f1]">{def.bonusDesc}</p>
                      </div>

                      {contributors.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 border-t border-[#2a384a]/70 pt-2 text-xs">
                          <span className="text-[#93a4b8]">Mitwirkende:</span>
                          {contributors.map((c) => (
                            <span
                              key={c.id}
                              className="rounded-md border border-[#2a384a] bg-[#121821] px-2 py-0.5 font-medium"
                              style={{ color: c.color }}
                            >
                              {c.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>

            {/* Planetary Terraforming */}
            <section className="space-y-3 border-t border-[#2a384a] pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-[#eef4fa]">
                  🌍 Planeten-Terraforming
                </h3>
                {mirrorReady && (
                  <span className="font-display rounded-md border border-[#34d399]/45 bg-[#34d399]/12 px-2 py-0.5 text-xs font-semibold text-[#34d399]">
                    🌱 Terraform-Spiegel aktiv (2× Tempo)
                  </span>
                )}
              </div>
              {terraformTargets.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#2a384a] bg-[#121821]/60 p-4 text-xs leading-relaxed text-[#93a4b8]">
                  Noch kein Exoplanet entdeckt. Sobald Ares-IV, Pyros, Kryos-II oder Xeno-Vael entdeckt sind und Kolonien mit Terraform-Station oder Terraform-Saat arbeiten, erblühen dort Ozeane und Wälder.
                </p>
              ) : (
                <ul className="grid gap-3 sm:grid-cols-2">
                  {terraformTargets.map((b) => {
                    const tp = Math.round(b.terraformProgress ?? 0);
                    const living = b.terraformed || tp >= 100;
                    const colonyCount = world.colonies.filter((c) => c.bodyId === b.id).length;
                    return (
                      <li key={b.id} className="obs-card space-y-2 rounded-xl p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-sm font-semibold text-[#eef4fa]">
                            {b.icon} {b.name}
                          </span>
                          <span
                            className={`font-display rounded-md border px-2 py-0.5 text-xs font-semibold tabular-nums ${
                              living
                                ? 'border-[#34d399]/50 bg-[#34d399]/15 text-[#34d399]'
                                : tp > 0
                                  ? 'border-[#67d4f1]/50 bg-[#67d4f1]/15 text-[#67d4f1]'
                                  : 'border-[#2a384a] bg-[#121821] text-[#93a4b8]'
                            }`}
                          >
                            {living ? 'Lebende Welt!' : `${tp} %`}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[#121821]">
                          <div
                            className={`h-full rounded-full transition-all ${
                              living ? 'bg-[#34d399]' : 'bg-gradient-to-r from-[#f5b942] via-[#67d4f1] to-[#34d399]'
                            }`}
                            style={{ width: `${tp}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-xs text-[#93a4b8]">
                          <span>
                            {living
                              ? 'Ozeane, Atmosphäre & grüne Biosphäre etabliert'
                              : colonyCount > 0
                                ? `${colonyCount} Kolonie(n) vor Ort`
                                : 'Keine Kolonie vor Ort'}
                          </span>
                          <span className="font-display tabular-nums">
                            {b.hasOcean ? '🌊' : ''} {b.hasAtmosphere ? '💨' : ''} {b.hasClouds ? '☁️' : ''}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        ) : (
          <div className="space-y-6">
        {/* Lunar & Offworld Colonies */}
        <section className="space-y-3">
          <h3 className="font-display text-sm font-semibold text-[#eef4fa]">
            🌕 Mond- & Außenwelt-Kolonien
          </h3>
          {world.colonies.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#2a384a] bg-[#121821]/60 p-4 text-xs leading-relaxed text-[#93a4b8]">
              Noch keine Kolonie. Völker ab Epoche 6 mit Raumhafen starten autonom die erste Mond-Expedition —
              sobald genug H₂-Raketentreibstoff und Stahl bereitliegen.
            </p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {world.colonies.map((colony) => {
                const civ = world.civilizations.find((c) => c.id === colony.civId);
                const tier = COLONY_TIER_META[colony.tier];
                const needs = colony.needs ?? {
                  water: colony.lifeSupport,
                  food: colony.lifeSupport,
                  lifeSupport: colony.lifeSupport,
                  health: Math.round((colony.lifeSupport + colony.morale) / 2),
                  morale: colony.morale,
                };
                const supplyEnRoute = active.some(
                  (m) => m.targetColonyId === colony.id && m.toBodyId === colony.bodyId,
                );
                const barColor = (v: number) =>
                  v >= 65 ? 'bg-[#34d399]' : v >= 35 ? 'bg-[#f5b942]' : 'bg-[#f87171]';
                const compactNeeds = [
                  { icon: '💧', label: 'Wasser', val: needs.water },
                  { icon: '🍞', label: 'Nahrung', val: needs.food },
                  { icon: '🫁', label: 'Leben', val: needs.lifeSupport },
                  { icon: '🩺', label: 'Gesund.', val: needs.health },
                  { icon: '😊', label: 'Moral', val: needs.morale },
                ];
                return (
                  <li key={colony.id} className="obs-card flex flex-col justify-between gap-3 rounded-xl p-4">
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-display truncate text-sm font-semibold text-[#eef4fa]">
                            {tier.icon} {colony.name}
                          </div>
                          <div className="mt-0.5 text-xs text-[#93a4b8]">
                            <span className="font-medium" style={{ color: civ?.color ?? '#eef4fa' }}>
                              {civ?.name ?? '—'}
                            </span>{' '}
                            · {tier.label} · {bodyName(world, colony.bodyId)}
                          </div>
                        </div>
                        <span className="font-display shrink-0 rounded-md border border-[#2a384a] bg-[#121821] px-2 py-0.5 text-xs font-semibold tabular-nums text-[#eef4fa]">
                          👥 {colony.population}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {supplyEnRoute && (
                          <span className="font-display rounded-md border border-[#67d4f1]/45 bg-[#67d4f1]/12 px-2 py-0.5 text-xs font-semibold text-[#67d4f1]">
                            📦 Nachschub unterwegs
                          </span>
                        )}
                        {colony.hydroponicsActive && (
                          <span className="font-display rounded-md border border-[#34d399]/45 bg-[#34d399]/12 px-2 py-0.5 text-xs font-semibold text-[#34d399]">
                            🌱 Hydroponik
                          </span>
                        )}
                        {!supplyEnRoute && colony.shortages.length > 0 && (
                          <span className="font-display rounded-md border border-[#f87171]/45 bg-[#f87171]/12 px-2 py-0.5 text-xs font-semibold text-[#f87171]">
                            {colony.shortages[0]}
                          </span>
                        )}
                      </div>

                      <div className="space-y-1.5 rounded-lg border border-[#2a384a] bg-[#121821]/75 p-2.5">
                        {compactNeeds.map((n) => (
                          <div key={n.label} className="flex items-center gap-2 text-xs">
                            <span className="w-20 shrink-0 truncate text-[#93a4b8]">
                              {n.icon} {n.label}
                            </span>
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#0b0f14]">
                              <div
                                className={`h-full rounded-full transition-all ${barColor(n.val)}`}
                                style={{ width: `${Math.max(0, Math.min(100, Math.round(n.val)))}%` }}
                              />
                            </div>
                            <span className="font-display w-9 shrink-0 text-right font-semibold tabular-nums text-[#eef4fa]">
                              {Math.round(n.val)}%
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="font-display grid grid-cols-3 gap-1.5 rounded-lg border border-[#2a384a] bg-[#121821]/55 px-2.5 py-1.5 text-xs tabular-nums">
                        <span className="text-[#67d4f1]">
                          ⚡ {Math.floor(colony.he3Harvested)} He-3
                        </span>
                        <span className="text-[#eef4fa]">
                          🔩 {Math.floor(colony.titaniumHarvested)} Ti
                        </span>
                        <span className="text-[#93a4b8] text-right">
                          🏠 {Math.floor(colony.he3ShippedHome)} heim
                        </span>
                      </div>

                      {colony.buildings.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 text-xs text-[#93a4b8]">
                          {colony.buildings.map((b, idx) => (
                            <span
                              key={`${b}-${idx}`}
                              title={COLONY_BUILDING_META[b].label}
                              className="rounded-md border border-[#2a384a] bg-[#121821] px-1.5 py-0.5"
                            >
                              {COLONY_BUILDING_META[b].icon}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onFlyToColony(colony)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#67d4f1]/50 bg-[#67d4f1]/15 px-3 py-2 text-xs font-semibold text-[#eef4fa] transition hover:border-[#67d4f1] hover:bg-[#67d4f1]/25 cursor-pointer"
                    >
                      <Compass className="h-3.5 w-3.5 text-[#67d4f1]" />
                      <span>Zur Kolonie fliegen</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {scanTargets.length > 0 && (
            <div className="obs-card space-y-1.5 rounded-xl px-3.5 py-2.5 text-xs">
              <div className="font-semibold text-[#93a4b8]">🔭 Exoplaneten & Observatoriums-Scan</div>
              {scanTargets.map((b) => (
                <div key={b.id} className="flex items-center justify-between gap-3">
                  <span className={b.discovered || b === nextScan ? 'text-[#eef4fa]' : 'text-[#93a4b8]'}>
                    {b.discovered || b === nextScan ? b.icon : '❔'}{' '}
                    <span className="font-medium">{b.discovered || b === nextScan ? b.name : 'Unbekannte Welt'}</span>
                    {b.discovered && (
                      <span className="text-[#93a4b8]">
                        {' '}
                        · {world.colonies.filter((c) => c.bodyId === b.id).length} Kolonien
                      </span>
                    )}
                  </span>
                  <span
                    className={`font-display font-semibold tabular-nums ${
                      b.discovered ? 'text-[#34d399]' : b === nextScan ? 'text-[#67d4f1]' : 'text-[#93a4b8]'
                    }`}
                  >
                    {b.discovered ? 'Entdeckt' : b === nextScan ? `${Math.round(b.scanProgress)} %` : 'Wartet'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Xeno-Ruins */}
        {world.xenoSites.some((x) => world.celestialBodies.find((b) => b.id === x.bodyId)?.discovered) && (
          <section className="space-y-3 border-t border-[#2a384a] pt-5">
            <h3 className="font-display text-sm font-semibold text-[#eef4fa]">🏛️ Xeno-Ruinen</h3>
            <ul className="grid gap-3 sm:grid-cols-2">
              {world.xenoSites
                .filter((x) => world.celestialBodies.find((b) => b.id === x.bodyId)?.discovered)
                .map((site) => {
                  const frag = XENO_FRAGMENT_META[site.techFragment];
                  const finder = world.civilizations.find((c) => c.id === site.excavatedByCivId);
                  const done = site.excavatedByCivId !== null;
                  return (
                    <li key={site.id} className="obs-card space-y-2 rounded-xl p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-display truncate text-sm font-semibold text-[#eef4fa]">{site.name}</div>
                          <div className="mt-0.5 text-xs text-[#93a4b8]">
                            {bodyName(world, site.bodyId)} · Gefahr{' '}
                            <span className={site.hazardLevel >= 0.65 ? 'text-[#f87171]' : 'text-[#f5b942]'}>
                              {Math.round(site.hazardLevel * 100)} %
                            </span>
                          </div>
                        </div>
                        <span
                          className={`font-display shrink-0 rounded-md border px-2 py-0.5 text-xs font-semibold ${
                            done
                              ? 'border-[#34d399]/50 bg-[#34d399]/15 text-[#34d399]'
                              : 'border-[#2a384a] bg-[#121821] text-[#93a4b8]'
                          }`}
                          title={frag.desc}
                        >
                          {done ? `${frag.icon} ${frag.label}` : '❔ Fragment'}
                        </span>
                      </div>
                      <p className="text-xs italic leading-relaxed text-[#93a4b8]">{site.lore}</p>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[#1a2330]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#34d399] to-[#67d4f1] transition-all"
                          style={{ width: `${Math.round(site.excavationProgress)}%` }}
                        />
                      </div>
                      <div className="font-display flex justify-between text-xs tabular-nums text-[#93a4b8]">
                        <span className="font-semibold text-[#34d399]">⛏️ {Math.round(site.excavationProgress)} %</span>
                        <span>
                          {done ? (
                            <span style={{ color: finder?.color ?? '#eef4fa' }}>
                              Geborgen von {finder?.name ?? '—'}
                              {site.recoveredByCivIds.length > 1 && ` +${site.recoveredByCivIds.length - 1}`}
                            </span>
                          ) : (
                            `${world.colonies.filter((c) => c.bodyId === site.bodyId).length} Kolonien graben`
                          )}
                        </span>
                      </div>
                    </li>
                  );
                })}
            </ul>
          </section>
        )}

        {/* Active Missions */}
        <section className="space-y-3 border-t border-[#2a384a] pt-5">
          <h3 className="font-display text-sm font-semibold text-[#eef4fa]">
            🚀 Missionen im Flug
          </h3>
          {active.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#2a384a] bg-[#121821]/60 px-4 py-3.5 text-xs text-[#93a4b8]">
              Aktuell ist keine Rakete unterwegs.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {active.map((m) => (
                <MissionRow key={m.id} world={world} mission={m} />
              ))}
            </ul>
          )}
        </section>

        {/* History */}
        {recent.length > 0 && (
          <section className="space-y-3 border-t border-[#2a384a] pt-5">
            <h3 className="font-display text-sm font-semibold text-[#eef4fa]">
              📜 Letzte Missionen & Fehlstarts
            </h3>
            <ul className="space-y-2.5">
              {recent.map((m) => (
                <MissionRow key={m.id} world={world} mission={m} />
              ))}
            </ul>
          </section>
        )}
          </div>
        )}
      </div>
    </ObservatoryDrawer>
  );
}
