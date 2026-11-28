import { useState } from 'react';
import { Users } from 'lucide-react';
import { EPOCH_NAMES } from '../sim/data/catalog';
import { MASTERY_DOMAINS, getGood, getTotalFood } from '../sim/data/economyCatalog';
import { Civilization, DomesticatedSpecies, SelectionTarget, WorldState } from '../sim/types';
import { Vec3 } from '../sim/vec3';
import { ObservatoryDrawer } from './ObservatoryDrawer';

export interface CivOverviewDrawerProps {
  world: WorldState;
  onClose: () => void;
  onSelect: (target: SelectionTarget) => void;
  onFlyTo: (pos: Vec3, targetDistance?: number) => void;
}

const SPECIES_ICONS: Record<DomesticatedSpecies, string> = {
  cattle: '🐄',
  sheep: '🐑',
  bees: '🐝',
  horses: '🐎',
};

interface CivRow {
  civ: Civilization;
  values: Record<ColumnId, number>;
  bestMastery: string;
  species: string;
}

type ColumnId =
  | 'epoch'
  | 'pop'
  | 'settlements'
  | 'happiness'
  | 'intelligence'
  | 'devotion'
  | 'points'
  | 'food'
  | 'water'
  | 'wood'
  | 'stone'
  | 'buildings'
  | 'mastery'
  | 'cards'
  | 'allies'
  | 'conflicts'
  | 'co2';

/** Columns in display order; `lowIsGood` marks columns where the smallest value is highlighted. */
const COLUMNS: { id: ColumnId; label: string; title: string; lowIsGood?: boolean }[] = [
  { id: 'epoch', label: 'Epoche', title: 'Aktuelle Epoche (+ Fortschritt zur nächsten)' },
  { id: 'pop', label: '👥 Bev.', title: 'Bevölkerung' },
  { id: 'settlements', label: '🏘️ Sdl.', title: 'Anzahl Siedlungen' },
  { id: 'happiness', label: '😊 Glück', title: 'Ø Zufriedenheit der Bürger' },
  { id: 'intelligence', label: '🧠 IQ', title: 'Intelligenz des Volkes' },
  { id: 'devotion', label: '🙏 Hingabe', title: 'Zuneigung zum Weltgeist' },
  { id: 'points', label: '⭐ Pkt/J', title: 'Weltpunkte pro Jahr' },
  { id: 'food', label: '🍞 Nahrung', title: 'Gesamte Nahrungsvorräte aller Siedlungen' },
  { id: 'water', label: '💧 Wasser', title: 'Gesamte Wasservorräte' },
  { id: 'wood', label: '🪵 Holz', title: 'Gesamte Holzvorräte' },
  { id: 'stone', label: '🪨 Stein', title: 'Gesamte Steinvorräte' },
  { id: 'buildings', label: '🏗️ Geb.', title: 'Gebäude in allen Siedlungen' },
  { id: 'mastery', label: '🎓 Ø Meist.', title: 'Durchschnittliche Meisterschaft über alle Domänen' },
  { id: 'cards', label: '🃏 Karten', title: 'Gehortete Epochen-Karten' },
  { id: 'allies', label: '🤝 Bünd.', title: 'Bündnisse & Handelspartner' },
  { id: 'conflicts', label: '⚔️ Konfl.', title: 'Rivalitäten & Konflikte', lowIsGood: true },
  { id: 'co2', label: '🏭 CO₂', title: 'Netto-CO₂ pro Jahr', lowIsGood: true },
];

function buildRow(world: WorldState, civ: Civilization): CivRow {
  const settlements = world.settlements.filter((s) => s.civId === civ.id);
  const citizens = world.citizens.filter((c) => c.civId === civ.id);
  const sumGood = (fn: (goods: (typeof settlements)[number]['goods']) => number) =>
    settlements.reduce((sum, s) => sum + fn(s.goods), 0);
  const relations = world.diplomacy.filter((r) => r.civAId === civ.id || r.civBId === civ.id);
  const masteryValues = MASTERY_DOMAINS.map((d) => ({ d, v: civ.mastery[d.id] ?? 0 }));
  const best = masteryValues.reduce((a, b) => (b.v > a.v ? b : a));
  return {
    civ,
    values: {
      epoch: civ.epoch + civ.epochProgress / 100,
      pop: citizens.length,
      settlements: settlements.length,
      happiness:
        citizens.length > 0
          ? citizens.reduce((s, c) => s + c.needs.happiness, 0) / citizens.length
          : 0,
      intelligence: civ.intelligence,
      devotion: civ.devotion,
      points: civ.pointsPerYear,
      food: sumGood((g) => getTotalFood(g)),
      water: sumGood((g) => getGood(g, 'water')),
      wood: sumGood((g) => getGood(g, 'wood')),
      stone: sumGood((g) => getGood(g, 'stone')),
      buildings: settlements.reduce((s, st) => s + st.buildings.length, 0),
      mastery: masteryValues.reduce((s, m) => s + m.v, 0) / masteryValues.length,
      cards: civ.heldCardIds.length,
      allies: relations.filter((r) => r.status === 'alliance' || r.status === 'trade').length,
      conflicts: relations.filter((r) => r.status === 'rivalry' || r.status === 'conflict').length,
      co2: civ.annualCo2Net,
    },
    bestMastery: best.v > 0 ? `${best.d.icon} ${best.d.label} ${Math.round(best.v)} %` : '—',
    species: civ.domesticatedSpecies.map((s) => SPECIES_ICONS[s]).join(' ') || '—',
  };
}

function formatCell(id: ColumnId, v: number): string {
  if (id === 'epoch') return `${Math.floor(v)} · ${Math.round((v % 1) * 100)} %`;
  if (id === 'mastery' || id === 'happiness') return `${Math.round(v)} %`;
  if (id === 'co2') return v.toFixed(1);
  return Math.round(v).toLocaleString('de-DE');
}

export function CivOverviewDrawer({
  world,
  onClose,
  onSelect,
  onFlyTo,
}: CivOverviewDrawerProps) {
  const [sortBy, setSortBy] = useState<ColumnId>('pop');
  const [sortDesc, setSortDesc] = useState(true);

  const rows = world.civilizations.map((civ) => buildRow(world, civ));
  rows.sort((a, b) =>
    sortDesc ? b.values[sortBy] - a.values[sortBy] : a.values[sortBy] - b.values[sortBy],
  );

  // Best value per column (highlighted) — only meaningful with 2+ civs
  const bestByColumn = new Map<ColumnId, number>();
  if (rows.length > 1) {
    for (const col of COLUMNS) {
      const vals = rows.map((r) => r.values[col.id]);
      bestByColumn.set(col.id, col.lowIsGood ? Math.min(...vals) : Math.max(...vals));
    }
  }

  const toggleSort = (id: ColumnId) => {
    if (id === sortBy) setSortDesc((d) => !d);
    else {
      setSortBy(id);
      setSortDesc(true);
    }
  };

  const focusCiv = (civ: Civilization) => {
    onClose();
    onSelect({ kind: 'civ', id: civ.id });
    const cap = world.settlements.find((s) => s.civId === civ.id);
    if (cap) onFlyTo(world.tiles[cap.tileId].center, 15);
  };

  const headerExtra = (
    <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#34d399]/35 bg-[#34d399]/10 px-2.5 py-1 text-xs font-medium text-[#34d399]">
      <span className="h-2 w-2 rounded-full bg-[#34d399]" />
      <span>Bester Wert</span>
    </span>
  );

  return (
    <ObservatoryDrawer
      title="Völkerübersicht"
      subtitle={`Jahr ${world.year} · ${world.civilizations.length} Völker · Spaltenkopf klicken zum Sortieren, Zeile anklicken zum Hinfliegen`}
      icon={<Users className="h-5 w-5 text-[#67d4f1]" />}
      headerExtra={headerExtra}
      maxWidthClass="max-w-5xl"
      onClose={onClose}
    >
      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#2a384a] bg-[#121821]/60 py-12 text-center text-sm text-[#93a4b8]">
          Noch keine Völker auf diesem Planeten.
        </div>
      ) : (
        <div className="obs-card overflow-hidden rounded-xl">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead className="sticky top-0 z-10 border-b border-[#2a384a] bg-[#121821]">
                <tr className="font-display text-left text-xs font-semibold text-[#93a4b8]">
                  <th className="sticky left-0 z-20 border-r border-[#2a384a]/80 bg-[#121821] px-3 py-2.5">
                    Volk
                  </th>
                  {COLUMNS.map((col) => {
                    const active = sortBy === col.id;
                    return (
                      <th
                        key={col.id}
                        title={col.title}
                        onClick={() => toggleSort(col.id)}
                        className={`cursor-pointer whitespace-nowrap px-2.5 py-2.5 text-right transition hover:text-[#eef4fa] ${
                          active ? 'text-[#67d4f1]' : ''
                        }`}
                      >
                        {col.label}
                        {active ? (sortDesc ? ' ▼' : ' ▲') : ''}
                      </th>
                    );
                  })}
                  <th className="whitespace-nowrap px-3 py-2.5">Top-Meisterschaft</th>
                  <th className="whitespace-nowrap px-3 py-2.5">🐾 Tiere</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.civ.id}
                    onClick={() => focusCiv(row.civ)}
                    className="group cursor-pointer border-t border-[#2a384a]/70 transition-colors hover:bg-[#1a2330]"
                  >
                    <td className="sticky left-0 z-10 whitespace-nowrap border-r border-[#2a384a]/70 bg-[#141c27] px-3 py-2.5 transition-colors group-hover:bg-[#1a2330]">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="h-3 w-3 shrink-0 rounded-full ring-1 ring-white/15"
                          style={{ backgroundColor: row.civ.color }}
                        />
                        <div>
                          <div className="font-display text-sm font-semibold text-[#eef4fa]">
                            {row.civ.isAlien ? '👽 ' : ''}
                            {row.civ.name}
                          </div>
                          <div className="text-xs text-[#93a4b8]">
                            {EPOCH_NAMES[row.civ.epoch - 1] ?? ''}
                          </div>
                        </div>
                      </div>
                    </td>
                    {COLUMNS.map((col) => {
                      const v = row.values[col.id];
                      const isBest = bestByColumn.get(col.id) === v;
                      const isSortedCol = sortBy === col.id;
                      return (
                        <td
                          key={col.id}
                          className={`font-display whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums ${
                            isBest
                              ? 'font-semibold text-[#34d399]'
                              : isSortedCol
                                ? 'font-medium text-[#67d4f1]'
                                : 'text-[#eef4fa]'
                          }`}
                        >
                          {formatCell(col.id, v)}
                        </td>
                      );
                    })}
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs text-[#eef4fa]">
                      {row.bestMastery}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-sm">{row.species}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </ObservatoryDrawer>
  );
}
