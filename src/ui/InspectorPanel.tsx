import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Brain,
  Check,
  Compass,
  Crown,
  FlaskConical,
  Hammer,
  Hand,
  Handshake,
  Heart,
  Home,
  MapPin,
  Navigation,
  Package,
  Pencil,
  ScrollText,
  Sparkles,
  Star,
  Users,
  Video,
  X,
} from 'lucide-react';
import { ARTIFACT_BY_ID, getArtifactBonusesForCiv, getOriginalPowerText } from '../sim/artifacts';
import {
  FATE_CARD_BY_ID,
  HandCard,
  getCardCount,
  getCardIdForResource,
  getCardStyle,
  getEffectiveCardCost,
} from '../sim/cards';
import { getSettlementSpaceUsage } from '../sim/citySpace';
import { COLONY_BUILDING_META, COLONY_TIER_META } from '../sim/colonies';
import {
  BIOME_LABELS,
  BUILDING_LABELS,
  BUILDING_SPACE_COST,
  EPOCH_NAMES,
  HEX_SPACE_CAPACITY,
  ITEM_META,
  LANDMARK_LABELS,
  PICKUP_META,
  RESOURCE_LABELS,
  ROLE_LABELS,
  SEASON_LABELS,
  TRAIT_META,
  WONDER_SPACE_COST,
} from '../sim/data/catalog';
import {
  GOOD_BY_ID,
  GOOD_CATALOG,
  GOOD_CATEGORY_LABELS,
  GoodCategory,
  MASTERY_DOMAINS,
  MAX_DEPOSIT_RARITY,
  getDepositCategory,
  getDepositMaxCapacity,
  getDepositRarityMeta,
  getGood,
  getMasteryCapForEpoch,
  getMasteryEfficiency,
  getMasteryStageLabel,
} from '../sim/data/economyCatalog';
import { DECREE_BY_ID } from '../sim/decrees';
import { DIPLOMACY_STATUS_META } from '../sim/diplomacyAndEvents';
import { WorldEngine } from '../sim/engine';
import { MISSION_KIND_META, getYearFraction } from '../sim/missions';
import { WONDER_BY_ID } from '../sim/mythsAndWonders';
import { XENO_FRAGMENT_META } from '../sim/xeno';
import {
  BuildingType,
  Citizen,
  CitizenNeeds,
  CitizenRole,
  CitizenState,
  Civilization,
  DomesticatedSpecies,
  MasteryDomainId,
  MemoryEntry,
  MythKind,
  OffworldColony,
  ResourceType,
  SelectionTarget,
  Settlement,
  ShipPayloadKind,
  Tile,
} from '../sim/types';
import { Vec3 } from '../sim/vec3';

/** Phase 6A/6B space domains, grouped under 🚀 Sterne in the Civ Inspector. */
const STAR_MASTERY_IDS: MasteryDomainId[] = ['astro_craft', 'colony_craft', 'xeno_craft', 'terraform_craft'];

const SPECIES_BADGES: Record<DomesticatedSpecies, string> = {
  cattle: '🐄 Rinder',
  sheep: '🐑 Schafe',
  bees: '🐝 Bienen',
  horses: '🐎 Pferde',
};

const SHIP_PAYLOAD_LABELS: Record<ShipPayloadKind, string> = {
  alien_tech: '🔬 Alien-Technologie',
  spore_plague: '🦠 Sporen-Fracht',
  friendly_aliens: '👽 Freundliche Überlebende',
  hostile_aliens: '👾 Feindselige Überlebende',
};

const MYTH_KIND_LABELS: Record<MythKind, string> = {
  myth: 'Mythos',
  religion: 'Religion',
  philosophy: 'Philosophie',
};

const WILDLIFE_RESOURCES = new Set<ResourceType>([
  'cattle',
  'sheep',
  'wild_game',
  'fish',
  'bees',
  'horses',
]);

function renderDepositStatusBadge(resource: ResourceType, amount: number, rarity = 0) {
  const cat = getDepositCategory(resource);
  if (!cat) return null;
  const maxCap = getDepositMaxCapacity(resource, rarity);
  const rounded = Math.max(0, Math.round(amount));

  let toneClass = 'border-[#2a384a] bg-[#121821] text-[#93a4b8]';
  let text = '';

  if (cat === 'plant') {
    if (amount <= 0) {
      toneClass = 'border-[#f5b942]/45 bg-[#f5b942]/12 text-[#f5b942]';
      text = '🌱 Abgeerntet — wächst nächstes Jahr nach';
    } else {
      toneClass = 'border-[#34d399]/40 bg-[#34d399]/12 text-[#34d399]';
      text = '🌱 Regeneriert jährlich automatisch';
    }
  } else if (cat === 'animal') {
    if (amount <= 1) {
      toneClass = 'border-[#f87171]/45 bg-[#f87171]/12 text-[#f87171]';
      text = '⚠️ Letztes Einzeltier — keine Fortpflanzung, vom Aussterben bedroht!';
    } else {
      toneClass = 'border-[#34d399]/40 bg-[#34d399]/12 text-[#34d399]';
      text = `🐾 Lebende Herde (+${Math.floor(amount / 2)} Jungtiere/J · Ausrottung bei 0)`;
    }
  } else if (cat === 'ore') {
    if (amount <= 0) {
      toneClass = 'border-[#f87171]/45 bg-[#f87171]/12 text-[#f87171]';
      text = `⚫ Mine erschöpft (0/${maxCap}) — mit 🔄 Quelle erneuern auffüllbar`;
    } else {
      toneClass = 'border-[#2a384a] bg-[#121821] text-[#93a4b8]';
      text = `⛏️ Endliches Vorkommen (${rounded}/${maxCap})`;
    }
  } else if (cat === 'water') {
    if (amount <= 0) {
      toneClass = 'border-[#f5b942]/45 bg-[#f5b942]/12 text-[#f5b942]';
      text = '💧 Quelle ausgetrocknet — erholt sich bei Regen';
    } else {
      toneClass = 'border-[#67d4f1]/40 bg-[#67d4f1]/12 text-[#67d4f1]';
      text = `💧 Regenerierende Quelle (${rounded}/${maxCap})`;
    }
  }

  return (
    <div className={`font-display rounded-md border px-2.5 py-1.5 text-xs leading-snug tabular-nums ${toneClass}`}>
      {text}
    </div>
  );
}

export interface InspectorPanelProps {
  engine: WorldEngine;
  selection: SelectionTarget;
  followCitizenId: number | null;
  onClose: () => void;
  onSelect: (target: SelectionTarget) => void;
  onRename: (target: SelectionTarget, newName: string) => void;
  onToggleFollow: (citizenId: number) => void;
  onToggleFavorite: (citizenId: number) => void;
  onPokeCitizen: (citizenId: number) => void;
  onFlyTo: (pos: Vec3, targetDistance?: number) => void;
  onOpenDecrees?: (civId?: number | null) => void;
  hand?: HandCard[];
  onUpgradeDeposit?: (tileId: number, handUid: string, cardsNeeded: number) => void;
}

const CITIZEN_STATE_LABELS: Record<CitizenState, string> = {
  idle: 'Ruht / Orientiert sich',
  gather: 'Sammelt Rohstoffe',
  return_resource: 'Trägt Vorräte heim',
  build: 'Baut an der Siedlung',
  explore: 'Erkundet das Umland',
  rest: 'Erholt sich',
  pilgrimage: 'Pilgert zu einem Wahrzeichen',
  trade: 'Handelt mit Nachbarvolk',
  patrol: 'Patrouilliert die Grenzen',
  logistics: '🚚 Logistik-Transport',
};

type NeedKey = Exclude<keyof CitizenNeeds, 'happiness'>;

const SURVIVAL_NEEDS: { key: NeedKey; label: string }[] = [
  { key: 'thirst', label: '💧 Durst' },
  { key: 'food', label: '🍞 Hunger' },
  { key: 'warmth', label: '🧥 Wärme/Kleidung' },
  { key: 'shelter', label: '🏠 Obdach' },
  { key: 'lighting', label: '🕯️ Licht' },
  { key: 'energy', label: '⚡ Ruhe' },
  { key: 'health', label: '❤️ Gesundheit' },
];

/** Higher needs with their unlock condition (min. epoch or min. settlement population). */
const CIVILIZATION_NEEDS: { key: NeedKey; label: string; minEpoch?: number; minPop?: number; lockTag: string }[] = [
  { key: 'security', label: '🛡️ Sicherheit', minPop: 10, lockTag: 'ab 10 Ew.' },
  { key: 'culture', label: '🎭 Kultur', minEpoch: 2, lockTag: 'Ep. 2+' },
  { key: 'comfort', label: '🛠️ Komfort', minEpoch: 2, lockTag: 'Ep. 2+' },
  { key: 'prestige', label: '💎 Prestige', minEpoch: 3, lockTag: 'Ep. 3+' },
  { key: 'education', label: '📚 Bildung', minEpoch: 3, lockTag: 'Ep. 3+' },
];

const GOOD_CATEGORY_ORDER: GoodCategory[] = ['basic', 'animal_nature', 'craft', 'metal_fuel', 'luxury'];

type SettlementTab = 'overview' | 'economy' | 'residents' | 'chronicle';
type CivTab = 'overview' | 'mastery' | 'culture' | 'cities';
type CitizenTab = 'status' | 'life';

function getLifeStageLabel(age: number, maxAge: number): string {
  const ratio = maxAge > 0 ? age / maxAge : 0;
  if (ratio < 0.22) return 'Jugend';
  if (ratio < 0.68) return 'Erwachsen';
  return 'Ältester';
}

function InlineEditableTitle({
  value,
  placeholder,
  onCommit,
}: {
  value: string;
  placeholder?: string;
  onCommit: (next: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setEditing(false);
    setDraft(value);
  }, [value]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  const finish = () => {
    const trimmed = draft.trim();
    if (trimmed) {
      onCommit(trimmed);
    } else {
      setDraft(value);
    }
    setEditing(false);
  };

  if (editing) {
    return (
      <form
        className="flex min-w-0 flex-1 items-center gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          finish();
        }}
      >
        <input
          ref={inputRef}
          type="text"
          maxLength={32}
          value={draft}
          placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={finish}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setDraft(value);
              setEditing(false);
            }
          }}
          className="font-display w-full min-w-0 rounded-md border border-[#67d4f1]/70 bg-[#0b0f14] px-2 py-0.5 text-sm font-semibold text-[#eef4fa] outline-none"
        />
        <button
          type="submit"
          className="rounded-md p-1 text-[#34d399] transition hover:bg-[#1a2330]"
          title="Speichern"
        >
          <Check className="h-3.5 w-3.5" />
        </button>
      </form>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      className="group flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1 py-0.5 text-left transition hover:bg-[#1a2330]"
      title="Klicken zum Umbenennen"
    >
      <span className="font-display truncate text-base font-semibold tracking-tight text-[#eef4fa]">
        {value || placeholder}
      </span>
      <Pencil className="h-3.5 w-3.5 shrink-0 text-[#93a4b8] opacity-0 transition group-hover:opacity-100" />
    </button>
  );
}

function MeterBar({
  label,
  value,
  max = 100,
  colorClass,
  valueText,
}: {
  label: string;
  value: number;
  max?: number;
  colorClass?: string;
  valueText?: string;
}) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const autoColor =
    colorClass ??
    (pct >= 70
      ? 'bg-[#34d399]'
      : pct >= 42
        ? 'bg-[#f5b942]'
        : 'bg-[#f87171]');

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="truncate text-[#93a4b8]">{label}</span>
        <span className="font-display shrink-0 font-semibold tabular-nums text-[#eef4fa]">
          {valueText ?? `${Math.round(value)}%`}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#0b0f14]/90 ring-1 ring-[#2a384a]/70">
        <div
          className={`h-full rounded-full transition-all duration-300 ${autoColor}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function TabBar<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: T; label: string; badge?: number }[];
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <div
      role="tablist"
      className="flex shrink-0 items-center border-b border-[#2a384a] bg-[#0b0f14]/55 px-2"
    >
      {tabs.map((tab) => {
        const isActive = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={`relative flex flex-1 items-center justify-center gap-1 border-b-2 px-1.5 py-2 text-xs font-medium transition cursor-pointer ${
              isActive
                ? 'border-[#67d4f1] bg-[#67d4f1]/8 font-semibold text-[#67d4f1]'
                : 'border-transparent text-[#93a4b8] hover:text-[#eef4fa]'
            }`}
          >
            <span className="truncate">{tab.label}</span>
            {tab.badge !== undefined && tab.badge > 0 && (
              <span
                className={`font-display rounded-full px-1.5 text-xs tabular-nums ${
                  isActive
                    ? 'bg-[#67d4f1]/20 text-[#67d4f1]'
                    : 'bg-[#1a2330] text-[#93a4b8]'
                }`}
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function ChronicleList({ title, entries }: { title: string; entries: MemoryEntry[] }) {
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#eef4fa]">
        <BookOpen className="h-3.5 w-3.5 text-[#67d4f1]" />
        <span>{title}</span>
      </h3>
      {entries.length === 0 ? (
        <p className="obs-card rounded-lg p-3 text-xs text-[#93a4b8]">
          Noch keine Einträge verzeichnet.
        </p>
      ) : (
        <div className="space-y-1.5">
          {entries.map((entry, idx) => (
            <div
              key={`${entry.year}-${idx}`}
              className="obs-card flex items-start gap-2.5 rounded-lg px-3 py-2 text-xs"
            >
              <span className="shrink-0 text-sm leading-none">{entry.icon}</span>
              <div className="min-w-0 flex-1">
                <p className="leading-snug text-[#eef4fa]">{entry.text}</p>
                <span className="font-display mt-0.5 block text-xs tabular-nums text-[#93a4b8]">
                  Jahr {entry.year}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function CultureAxisBar({
  leftLabel,
  rightLabel,
  value,
}: {
  leftLabel: string;
  rightLabel: string;
  value: number;
}) {
  const clamped = Math.max(-100, Math.min(100, value));
  const halfWidth = Math.abs(clamped) / 2;
  const isRight = clamped >= 0;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className={!isRight && Math.abs(clamped) > 10 ? 'font-semibold text-[#f5b942]' : 'text-[#93a4b8]'}>
          {leftLabel}
        </span>
        <span className="font-display text-xs tabular-nums text-[#93a4b8]">
          {clamped > 0 ? `+${Math.round(clamped)}` : Math.round(clamped)}
        </span>
        <span className={isRight && Math.abs(clamped) > 10 ? 'font-semibold text-[#34d399]' : 'text-[#93a4b8]'}>
          {rightLabel}
        </span>
      </div>
      <div className="relative h-2 w-full overflow-hidden rounded-full bg-[#0b0f14]/90 ring-1 ring-[#2a384a]/70">
        <div className="absolute left-1/2 top-0 h-full w-px bg-[#2a384a]" />
        <div
          className={`absolute top-0 h-full rounded-full transition-all duration-300 ${
            isRight ? 'bg-[#34d399]' : 'bg-[#f5b942]'
          }`}
          style={
            isRight
              ? { left: '50%', width: `${halfWidth}%` }
              : { left: `${50 - halfWidth}%`, width: `${halfWidth}%` }
          }
        />
      </div>
    </div>
  );
}

export function InspectorPanel({
  engine,
  selection,
  followCitizenId,
  onClose,
  onSelect,
  onRename,
  onToggleFollow,
  onToggleFavorite,
  onPokeCitizen,
  onFlyTo,
  onOpenDecrees,
  hand = [],
  onUpgradeDeposit,
}: InspectorPanelProps) {
  const [settlementTab, setSettlementTab] = useState<SettlementTab>('overview');
  const [civTab, setCivTab] = useState<CivTab>('overview');
  const [citizenTab, setCitizenTab] = useState<CitizenTab>('status');

  useEffect(() => {
    setSettlementTab('overview');
    setCivTab('overview');
    setCitizenTab('status');
  }, [selection?.kind, selection?.id]);

  if (!selection) return null;

  const state = engine.state;

  const renderCitizen = (citizen: Citizen | undefined) => {
    if (!citizen) {
      return (
        <div className="p-4 text-xs text-[#93a4b8]">
          Dieser Bewohner hat seine Lebensreise bereits vollendet.
        </div>
      );
    }

    const civ = state.civilizations.find((c) => c.id === citizen.civId);
    const settlement = state.settlements.find((s) => s.id === citizen.settlementId);
    const isFollowing = followCitizenId === citizen.id;
    const settlementPop = settlement
      ? state.citizens.filter((c) => c.settlementId === settlement.id).length
      : 0;
    const carriedArtifacts = state.artifacts.filter(
      (a) => a.holderKind === 'citizen' && a.holderCitizenId === citizen.id,
    );
    const craftedMasterwork = citizen.masterworkCreated
      ? state.masterworks.find((m) => m.name === citizen.masterworkCreated) ?? null
      : null;
    const livingParents = citizen.parentIds
      .map((pid) => state.citizens.find((c) => c.id === pid))
      .filter((c): c is Citizen => c !== undefined);
    const lifeStage = getLifeStageLabel(citizen.age, citizen.maxAge);

    return (
      <>
        {/* Fixed Header */}
        <div className="shrink-0 border-b border-[#2a384a] px-3.5 py-3">
          <div className="flex items-start justify-between gap-1.5">
            <InlineEditableTitle
              value={citizen.name}
              onCommit={(name) => onRename(selection, name)}
            />
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => onFlyTo(citizen.pos, 2.05)}
                className="rounded-lg border border-[#2a384a] bg-[#1a2330] p-1.5 text-[#67d4f1] transition hover:border-[#67d4f1]/60 hover:bg-[#67d4f1]/15 cursor-pointer"
                title="Zum Bewohner fliegen"
              >
                <Navigation className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-[#93a4b8] transition hover:bg-[#1a2330] hover:text-[#eef4fa] cursor-pointer"
                title="Schließen (ESC)"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
            {civ && (
              <button
                type="button"
                onClick={() => onSelect({ kind: 'civ', id: civ.id })}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#2a384a] bg-[#1a2330] px-2.5 py-0.5 font-medium text-[#eef4fa] transition hover:border-[#67d4f1]/60 hover:text-[#67d4f1] cursor-pointer"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: civ.color }}
                />
                <span>{civ.name}</span>
              </button>
            )}
            <span className="rounded-full border border-[#2a384a] bg-[#1a2330] px-2.5 py-0.5 text-[#eef4fa]">
              {ROLE_LABELS[citizen.role]}
            </span>
            <span className="font-display rounded-full border border-[#2a384a] bg-[#0b0f14]/60 px-2 py-0.5 tabular-nums text-[#93a4b8]">
              {Math.floor(citizen.age)} / {Math.floor(citizen.maxAge)} J.
            </span>
            {citizen.isAlien && (
              <span className="rounded-full border border-[#67d4f1]/50 bg-[#67d4f1]/12 px-2 py-0.5 font-medium text-[#67d4f1]">
                🛸 Alien
              </span>
            )}
            {(citizen.infectedYears ?? 0) > 0 && (
              <span
                className="font-display rounded-full border border-[#f87171]/50 bg-[#f87171]/12 px-2 py-0.5 font-semibold tabular-nums text-[#f87171]"
                title="Mit außerirdischen Sporen infiziert — Gesundheit sinkt, bis die Seuche abklingt"
              >
                🦠 Seuche ({citizen.infectedYears}J)
              </span>
            )}
          </div>

          {citizen.isHero && (
            <div className="mt-2 flex items-center gap-2 rounded-lg border border-[#f5b942]/55 bg-[#f5b942]/12 px-2.5 py-1.5 text-xs font-semibold text-[#f5b942]">
              <span className="text-sm leading-none">🌟</span>
              <span className="truncate">
                Genie / Legende: {citizen.heroTitle || 'Legende'}
              </span>
            </div>
          )}

          {citizen.masterworkCreated && (
            <div
              className="mt-1.5 flex items-center gap-2 rounded-lg border border-[#f5b942]/40 bg-[#1a2330] px-2.5 py-1.5 text-xs text-[#eef4fa]"
              title={craftedMasterwork?.bonusDesc ?? 'Unsterbliches Meisterwerk dieses Genies'}
            >
              <span className="text-sm leading-none">{craftedMasterwork?.icon ?? '🏆'}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold text-[#f5b942]">
                  Meisterwerk: {citizen.masterworkCreated}
                </div>
                {craftedMasterwork && (
                  <div className="truncate text-xs text-[#93a4b8]">
                    {craftedMasterwork.bonusDesc}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Tab Bar */}
        <TabBar<CitizenTab>
          active={citizenTab}
          onChange={setCitizenTab}
          tabs={[
            { id: 'status', label: 'Status' },
            { id: 'life', label: 'Leben', badge: citizen.memories.length },
          ]}
        />

        {/* Scrollable Body */}
        <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5">
          {citizenTab === 'status' && (
            <>
              {/* Action Buttons Row */}
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => onToggleFollow(citizen.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-semibold transition cursor-pointer ${
                    isFollowing
                      ? 'border-[#67d4f1]/70 bg-[#67d4f1]/18 text-[#67d4f1]'
                      : 'border-[#2a384a] bg-[#1a2330] text-[#eef4fa] hover:border-[#67d4f1]/50 hover:text-[#67d4f1]'
                  }`}
                >
                  <Video className="h-3.5 w-3.5 shrink-0" />
                  <span>{isFollowing ? 'Folgt' : 'Folgen'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleFavorite(citizen.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-semibold transition cursor-pointer ${
                    citizen.isFavorite
                      ? 'border-[#f5b942]/70 bg-[#f5b942]/18 text-[#f5b942]'
                      : 'border-[#2a384a] bg-[#1a2330] text-[#eef4fa] hover:border-[#f5b942]/50 hover:text-[#f5b942]'
                  }`}
                  title="Dynastie über Generationen verfolgen"
                >
                  <Star
                    className={`h-3.5 w-3.5 shrink-0 ${
                      citizen.isFavorite ? 'fill-[#f5b942] text-[#f5b942]' : ''
                    }`}
                  />
                  <span>Favorit</span>
                </button>

                <button
                  type="button"
                  onClick={() => onPokeCitizen(citizen.id)}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-[#2a384a] bg-[#1a2330] px-2 py-2 text-xs font-semibold text-[#eef4fa] transition hover:border-[#34d399]/60 hover:bg-[#34d399]/12 hover:text-[#34d399] cursor-pointer"
                  title="Sanft anstupsen — löst eine Reaktion aus"
                >
                  <Hand className="h-3.5 w-3.5 shrink-0" />
                  <span>Anstupsen</span>
                </button>
              </div>

              {/* Current State, Dynasty & Thought */}
              <section className="obs-card space-y-2.5 rounded-lg p-3">
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                  <span className="rounded-md border border-[#f5b942]/35 bg-[#f5b942]/10 px-2 py-0.5 font-medium text-[#f5b942]">
                    Dynastie {citizen.dynastyName} · Gen. {citizen.generation}
                  </span>
                  <span className="text-[#93a4b8]">{lifeStage}</span>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-[#2a384a]/70 pt-2 text-xs">
                  <span className="text-[#93a4b8]">Aktivität</span>
                  <span className="font-medium text-[#67d4f1]">
                    {CITIZEN_STATE_LABELS[citizen.state]}
                  </span>
                </div>

                {citizen.state === 'logistics' && citizen.logisticsOrder && (() => {
                  const order = citizen.logisticsOrder;
                  const fromSt = state.settlements.find((s) => s.id === order.fromSettlementId);
                  const toSt = state.settlements.find((s) => s.id === order.toSettlementId);
                  const gMeta = GOOD_BY_ID.get(order.good);
                  return (
                    <div className="flex items-center justify-between gap-2 rounded-md border border-[#67d4f1]/35 bg-[#121821] px-2.5 py-1.5 text-xs">
                      <span className="truncate text-[#eef4fa]">
                        {order.phase === 'pickup'
                          ? `Holung bei ${fromSt?.name ?? 'Schwesterstadt'}`
                          : `Lieferung nach ${toSt?.name ?? 'Heimatstadt'}`}
                      </span>
                      <span className="font-display shrink-0 font-semibold tabular-nums text-[#34d399]">
                        {gMeta?.icon ?? '📦'} {gMeta?.label ?? order.good}
                        {order.amount > 0 ? ` (${order.amount}×)` : ''}
                      </span>
                    </div>
                  );
                })()}

                <p className="rounded-md border border-[#67d4f1]/25 bg-[#0b0f14]/65 px-3 py-2 text-xs italic leading-relaxed text-[#eef4fa]">
                  „{citizen.thought}“
                </p>
              </section>

              {/* Traits */}
              {citizen.traits.length > 0 && (
                <section className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[#eef4fa]">Charakterzüge</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {citizen.traits.map((trait) => {
                      const meta = TRAIT_META[trait];
                      return (
                        <span
                          key={trait}
                          title={meta.desc}
                          className={`cursor-help rounded-md border border-[#2a384a] bg-[#1a2330] px-2.5 py-1 text-xs font-medium ${meta.color}`}
                        >
                          {meta.label}
                        </span>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Needs & Intelligence */}
              <section className="obs-card space-y-3 rounded-lg p-3">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#eef4fa]">
                  <Heart className="h-3.5 w-3.5 text-[#f87171]" />
                  <span>Bedürfnisse & Geist</span>
                </h3>

                <div className="rounded-md border border-[#2a384a] bg-[#0b0f14]/60 px-2.5 py-2">
                  <MeterBar label="😊 Zufriedenheit" value={citizen.needs.happiness} />
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[#34d399]">Überleben (Basis)</div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                    {SURVIVAL_NEEDS.map((n) => (
                      <MeterBar key={n.key} label={n.label} value={citizen.needs[n.key]} />
                    ))}
                  </div>
                </div>

                <div className="space-y-2 border-t border-[#2a384a]/70 pt-2.5">
                  <div className="text-xs font-semibold text-[#67d4f1]">
                    Zivilisation (ab Dorf / Ep. 2–3)
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                    {CIVILIZATION_NEEDS.map((n) => {
                      const epoch = civ?.epoch ?? 1;
                      const locked =
                        (n.minEpoch !== undefined && epoch < n.minEpoch) ||
                        (n.minPop !== undefined && settlementPop < n.minPop);
                      return locked ? (
                        <div
                          key={n.key}
                          className="space-y-1 opacity-60"
                          title="Noch nicht freigeschaltet"
                        >
                          <div className="flex items-center justify-between gap-1 text-xs">
                            <span className="truncate text-[#93a4b8]">{n.label}</span>
                            <span className="shrink-0 rounded border border-[#2a384a] bg-[#0b0f14]/70 px-1.5 text-xs text-[#93a4b8]">
                              🔒 {n.lockTag}
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-[#0b0f14]/80 ring-1 ring-[#2a384a]/60" />
                        </div>
                      ) : (
                        <MeterBar key={n.key} label={n.label} value={citizen.needs[n.key]} />
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-[#2a384a]/70 pt-2.5">
                  <MeterBar
                    label="Intelligenz"
                    value={citizen.intelligence}
                    colorClass="bg-[#67d4f1]"
                    valueText={`${Math.round(citizen.intelligence)} / 100`}
                  />
                </div>
              </section>
            </>
          )}

          {citizenTab === 'life' && (
            <>
              {/* Carried World Artifacts */}
              {carriedArtifacts.length > 0 && (
                <section className="space-y-2">
                  {carriedArtifacts.map((art) => {
                    const meta = ARTIFACT_BY_ID.get(art.id);
                    if (!meta) return null;
                    const pct = civ
                      ? civ.derivedTechs.includes(art.id)
                        ? 100
                        : art.researchByCiv[civ.id] ?? 0
                      : 0;
                    return (
                      <div
                        key={art.id}
                        className="obs-card space-y-2 rounded-lg border-[#f5b942]/60 p-3"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#f5b942]">
                          <Crown className="h-3.5 w-3.5" />
                          <span>Träger eines Welt-Artefakts</span>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#f5b942]/45 bg-[#0b0f14]/80 text-xl">
                            {meta.icon}
                          </span>
                          <div className="min-w-0">
                            <div className="font-display truncate text-sm font-semibold text-[#eef4fa]">
                              {meta.label}
                            </div>
                            <p className="text-xs leading-snug text-[#93a4b8]">
                              {getOriginalPowerText(meta)}
                            </p>
                          </div>
                        </div>
                        {civ && (
                          <MeterBar
                            label={`Teil-Forschung (${meta.derivedTechName})`}
                            value={pct}
                            colorClass={pct >= 100 ? 'bg-[#34d399]' : 'bg-[#f5b942]'}
                            valueText={pct >= 100 ? '100 % ✓' : `${Math.round(pct)} %`}
                          />
                        )}
                      </div>
                    );
                  })}
                </section>
              )}

              {/* Equipment & Carrying */}
              <section className="obs-card space-y-2.5 rounded-lg p-3">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#eef4fa]">
                  <Package className="h-3.5 w-3.5 text-[#f5b942]" />
                  <span>Ausrüstung & Traglast</span>
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {citizen.equipment.length > 0 ? (
                    citizen.equipment.map((itemId) => {
                      const meta = ITEM_META[itemId];
                      return (
                        <span
                          key={itemId}
                          title={meta.desc}
                          className="inline-flex cursor-help items-center gap-1 rounded-md border border-[#f5b942]/35 bg-[#f5b942]/10 px-2 py-1 text-xs font-medium text-[#f5b942]"
                        >
                          <span>{meta.icon}</span>
                          <span>{meta.label}</span>
                        </span>
                      );
                    })
                  ) : (
                    <span className="text-xs text-[#93a4b8]">
                      Keine Alltags-Gaben im Gepäck.
                    </span>
                  )}
                </div>
                {citizen.carrying && (
                  <div className="flex items-center justify-between rounded-md border border-[#2a384a] bg-[#0b0f14]/65 px-2.5 py-1.5 text-xs">
                    <span className="text-[#eef4fa]">
                      Trägt {GOOD_BY_ID.get(citizen.carrying.kind)?.icon ?? '📦'}{' '}
                      {GOOD_BY_ID.get(citizen.carrying.kind)?.label ?? citizen.carrying.kind}
                    </span>
                    <span className="font-display font-semibold tabular-nums text-[#34d399]">
                      +{Math.round(citizen.carrying.amount)}
                    </span>
                  </div>
                )}
              </section>

              {/* Family, Dynasty & Stats */}
              <section className="space-y-2">
                <h3 className="text-xs font-semibold text-[#eef4fa]">Dynastie & Lebensbilanz</h3>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="obs-card rounded-lg p-2.5">
                    <div className="font-display text-sm font-semibold tabular-nums text-[#eef4fa]">
                      {Math.round(citizen.stats.gathered)}
                    </div>
                    <div className="text-xs text-[#93a4b8]">Gesammelt</div>
                  </div>
                  <div className="obs-card rounded-lg p-2.5">
                    <div className="font-display text-sm font-semibold tabular-nums text-[#eef4fa]">
                      {citizen.stats.built}
                    </div>
                    <div className="text-xs text-[#93a4b8]">Gebaut</div>
                  </div>
                  <div className="obs-card rounded-lg p-2.5">
                    <div className="font-display text-sm font-semibold tabular-nums text-[#eef4fa]">
                      {citizen.childrenCount}
                    </div>
                    <div className="text-xs text-[#93a4b8]">Kinder</div>
                  </div>
                </div>

                <div className="obs-card space-y-2 rounded-lg p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#93a4b8]">Dynastie</span>
                    <span className="font-medium text-[#f5b942]">
                      {citizen.dynastyName} (Gen. {citizen.generation})
                    </span>
                  </div>
                  {livingParents.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-1 border-t border-[#2a384a]/70 pt-2">
                      <span className="text-[#93a4b8]">Eltern</span>
                      <div className="flex flex-wrap gap-1">
                        {livingParents.map((parent) => (
                          <button
                            key={parent.id}
                            type="button"
                            onClick={() => {
                              onSelect({ kind: 'citizen', id: parent.id });
                              onFlyTo(parent.pos, 2.05);
                            }}
                            className="rounded-md border border-[#2a384a] bg-[#0b0f14]/65 px-2 py-0.5 text-xs font-medium text-[#67d4f1] transition hover:border-[#67d4f1]/60 cursor-pointer"
                          >
                            {parent.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {settlement && (
                  <button
                    type="button"
                    onClick={() => {
                      const sTile = state.tiles[settlement.tileId];
                      onSelect({ kind: 'settlement', id: settlement.id });
                      if (sTile) onFlyTo(sTile.center);
                    }}
                    className="obs-card flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs transition hover:border-[#67d4f1]/60 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 text-[#93a4b8]">
                      <Home className="h-3.5 w-3.5 text-[#67d4f1]" />
                      <span>Heimatstadt:</span>
                      <strong className="font-semibold text-[#eef4fa]">{settlement.name}</strong>
                    </span>
                    <Navigation className="h-3.5 w-3.5 text-[#67d4f1]" />
                  </button>
                )}
              </section>

              {/* Personal Chronicle */}
              <ChronicleList title="Lebens-Chronik" entries={citizen.memories} />
            </>
          )}
        </div>
      </>
    );
  };

  const renderSettlement = (settlement: Settlement | undefined) => {
    if (!settlement) {
      return <div className="p-4 text-xs text-[#93a4b8]">Siedlung nicht gefunden.</div>;
    }

    const civ = state.civilizations.find((c) => c.id === settlement.civId);
    const tile = state.tiles[settlement.tileId];
    const localCitizens = state.citizens.filter((c) => c.settlementId === settlement.id);
    const localMonuments = state.monuments.filter((m) => m.settlementId === settlement.id);
    const localWonders = state.wonders.filter((w) => w.settlementId === settlement.id);
    const space = getSettlementSpaceUsage(state, settlement);
    const hexCount = 1 + settlement.districtTileIds.length;
    const isSpaceTight = space.free <= 3;

    const buildingCounts = new Map<BuildingType, number>();
    for (const b of settlement.buildings) {
      buildingCounts.set(b, (buildingCounts.get(b) ?? 0) + 1);
    }

    const roleCounts = new Map<CitizenRole, number>();
    for (const c of localCitizens) {
      roleCounts.set(c.role, (roleCounts.get(c.role) ?? 0) + 1);
    }

    const stockedByCategory = GOOD_CATEGORY_ORDER.map((cat) => ({
      cat,
      goods: GOOD_CATALOG.filter((g) => g.category === cat)
        .map((meta) => ({ meta, qty: settlement.goods[meta.id] ?? 0 }))
        .filter((g) => g.qty >= 0.5),
    })).filter((c) => c.goods.length > 0);
    const activeLogisticsCarriers = state.citizens.filter(
      (c) =>
        c.state === 'logistics' &&
        c.logisticsOrder &&
        (c.logisticsOrder.toSettlementId === settlement.id || c.logisticsOrder.fromSettlementId === settlement.id),
    );
    const logisticsLog = settlement.logisticsLog ?? [];

    return (
      <>
        {/* Fixed Header */}
        <div className="shrink-0 border-b border-[#2a384a] px-3.5 py-3">
          <div className="flex items-start justify-between gap-1.5">
            <InlineEditableTitle
              value={settlement.name}
              onCommit={(name) => onRename(selection, name)}
            />
            <div className="flex shrink-0 items-center gap-1">
              {tile && (
                <button
                  type="button"
                  onClick={() => onFlyTo(tile.center, 15.5)}
                  className="rounded-lg border border-[#2a384a] bg-[#1a2330] p-1.5 text-[#67d4f1] transition hover:border-[#67d4f1]/60 hover:bg-[#67d4f1]/15 cursor-pointer"
                  title="Zur Stadt fliegen"
                >
                  <Navigation className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-[#93a4b8] transition hover:bg-[#1a2330] hover:text-[#eef4fa] cursor-pointer"
                title="Schließen (ESC)"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="rounded-full border border-[#67d4f1]/40 bg-[#67d4f1]/12 px-2.5 py-0.5 font-semibold text-[#67d4f1]">
              Stufe {settlement.level}
              {settlement.isCapital ? ' · Hauptstadt' : ''}
            </span>
            {civ && (
              <button
                type="button"
                onClick={() => onSelect({ kind: 'civ', id: civ.id })}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#2a384a] bg-[#1a2330] px-2.5 py-0.5 font-medium text-[#eef4fa] transition hover:border-[#67d4f1]/60 hover:text-[#67d4f1] cursor-pointer"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: civ.color }}
                />
                <span>{civ.name}</span>
              </button>
            )}
          </div>
        </div>

        {/* Sticky Tab Bar */}
        <TabBar<SettlementTab>
          active={settlementTab}
          onChange={setSettlementTab}
          tabs={[
            { id: 'overview', label: 'Übersicht' },
            {
              id: 'economy',
              label: 'Wirtschaft',
              badge: settlement.shortages.length > 0 ? settlement.shortages.length : undefined,
            },
            { id: 'residents', label: 'Bewohner', badge: localCitizens.length },
            { id: 'chronicle', label: 'Chronik' },
          ]}
        />

        {/* Scrollable Body */}
        <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5">
          {settlementTab === 'overview' && (
            <>
              {/* Compact Shortage Jump Strip */}
              {settlement.shortages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSettlementTab('economy')}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#f87171]/50 bg-[#f87171]/12 px-3 py-2 text-left text-xs transition hover:border-[#f87171]/80 cursor-pointer"
                >
                  <span className="font-semibold text-[#f87171]">
                    ⚠️ {settlement.shortages.length} aktive{settlement.shortages.length === 1 ? 'r Engpass' : ' Engpässe'}
                  </span>
                  <span className="text-[#eef4fa]">Details in Wirtschaft</span>
                </button>
              )}

              {/* Housing, Bauplatz & Happiness */}
              <section className="obs-card space-y-3 rounded-lg p-3">
                <MeterBar
                  label="Einwohner / Wohnraum"
                  value={localCitizens.length}
                  max={Math.max(1, settlement.housingCapacity)}
                  colorClass="bg-[#67d4f1]"
                  valueText={`${localCitizens.length} / ${settlement.housingCapacity}`}
                />

                <div className="space-y-1.5">
                  <MeterBar
                    label="📐 Bauplatz"
                    value={space.used}
                    max={Math.max(1, space.capacity)}
                    colorClass={isSpaceTight ? 'bg-[#f5b942]' : 'bg-[#67d4f1]'}
                    valueText={`${space.used} / ${space.capacity} Platz · ${hexCount} 6-Eck${hexCount === 1 ? '' : 'e'}`}
                  />
                  {isSpaceTight && (
                    <p className="rounded-md border border-[#f5b942]/45 bg-[#f5b942]/12 px-2.5 py-1.5 text-xs font-medium text-[#f5b942]">
                      Spiele 🏘️ Stadt-Erweiterung auf eine freie Nachbarkachel (+{HEX_SPACE_CAPACITY} Platz)!
                    </p>
                  )}
                </div>

                <MeterBar label="Zufriedenheit" value={settlement.happiness} />

                {settlement.happinessFactors.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {settlement.happinessFactors.map((f, idx) => (
                      <span
                        key={`${f.label}-${idx}`}
                        className={`font-display rounded-md px-2 py-0.5 text-xs font-medium tabular-nums ${
                          f.delta >= 0
                            ? 'bg-[#34d399]/15 text-[#34d399]'
                            : 'bg-[#f87171]/15 text-[#f87171]'
                        }`}
                      >
                        {f.label} {f.delta >= 0 ? `+${f.delta}` : f.delta}
                      </span>
                    ))}
                  </div>
                )}
              </section>

              {/* Active Construction Site */}
              {settlement.construction && (
                <section className="obs-card rounded-lg border-[#34d399]/40 p-3">
                  <MeterBar
                    label={`🏗️ Baustelle: ${settlement.construction.label}`}
                    value={settlement.construction.progress}
                    colorClass="bg-[#34d399]"
                  />
                </section>
              )}

              {/* Buildings */}
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#eef4fa]">
                  <Hammer className="h-3.5 w-3.5 text-[#34d399]" />
                  <span>Gebäude ({settlement.buildings.length})</span>
                </h3>
                {buildingCounts.size === 0 ? (
                  <p className="obs-card rounded-lg p-3 text-xs text-[#93a4b8]">
                    Noch keine Gebäude errichtet.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {Array.from(buildingCounts.entries()).map(([bType, count]) => (
                      <span
                        key={bType}
                        className="obs-card inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-[#eef4fa]"
                      >
                        <span>{BUILDING_LABELS[bType]}</span>
                        <span className="font-display font-semibold tabular-nums text-[#f5b942]">
                          ×{count}
                        </span>
                        <span className="font-display tabular-nums text-[#93a4b8]">
                          ({BUILDING_SPACE_COST[bType] * count} Platz)
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </section>

              {/* Local World Wonders */}
              {localWonders.length > 0 && (
                <section className="space-y-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#eef4fa]">
                    <Crown className="h-3.5 w-3.5 text-[#f5b942]" />
                    <span>Weltwunder ({localWonders.length})</span>
                  </h3>
                  {localWonders.map((wonder) => {
                    const meta = WONDER_BY_ID.get(wonder.id);
                    if (!meta) return null;
                    const completed = wonder.progress >= 100;
                    const pct = Math.max(0, Math.min(100, Math.round(wonder.progress)));
                    const wTile = state.tiles[wonder.tileId];

                    return (
                      <div
                        key={wonder.id}
                        className={`obs-card space-y-2.5 rounded-lg p-3 ${
                          completed ? 'border-[#f5b942]/55' : 'border-[#67d4f1]/45'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs font-semibold ${
                              completed ? 'text-[#f5b942]' : 'text-[#67d4f1]'
                            }`}
                          >
                            {completed ? '🏛️ Vollendetes Weltwunder' : '🏗️ Weltwunder-Baustelle'}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              onSelect({ kind: 'tile', id: wonder.tileId });
                              onFlyTo(wTile ? wTile.center : wonder.pos, 14.5);
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-[#2a384a] bg-[#0b0f14]/65 px-2 py-0.5 text-xs font-medium text-[#67d4f1] transition hover:border-[#67d4f1]/60 cursor-pointer"
                            title="Zum Weltwunder fliegen"
                          >
                            <Navigation className="h-3 w-3" />
                            <span>Fokus</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-2.5">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#2a384a] bg-[#0b0f14]/70 text-xl">
                            {meta.icon}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="font-display truncate text-sm font-semibold text-[#eef4fa]">
                              {meta.label}{' '}
                              <span className="text-xs font-normal text-[#93a4b8]">
                                ({WONDER_SPACE_COST[wonder.id]} Platz)
                              </span>
                            </div>
                            <p className="text-xs leading-snug text-[#93a4b8]">{meta.summary}</p>
                          </div>
                        </div>

                        <MeterBar
                          label={
                            completed
                              ? `Vollendet Jahr ${wonder.completedYear ?? state.year}`
                              : `Baubeginn Jahr ${wonder.startedYear}`
                          }
                          value={pct}
                          colorClass={completed ? 'bg-[#f5b942]' : 'bg-[#67d4f1]'}
                          valueText={completed ? '100 % ✓' : `${pct} %`}
                        />
                      </div>
                    );
                  })}
                </section>
              )}

              {/* Local Hero Monuments */}
              {localMonuments.length > 0 && (
                <section className="space-y-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#eef4fa]">
                    <span>🗽</span>
                    <span>Helden-Denkmäler ({localMonuments.length})</span>
                  </h3>
                  <div className="space-y-1.5">
                    {localMonuments.map((m) => (
                      <div
                        key={m.id}
                        className="obs-card flex items-center justify-between gap-2 rounded-lg border-[#f5b942]/35 px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="text-base leading-none">🗽</span>
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-[#eef4fa]">{m.heroName}</div>
                            <div className="truncate text-[#93a4b8]">{m.heroTitle}</div>
                          </div>
                        </div>
                        <span className="font-display shrink-0 rounded-md border border-[#2a384a] bg-[#0b0f14]/65 px-2 py-0.5 tabular-nums text-[#93a4b8]">
                          Jahr {m.yearBuilt}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}

          {settlementTab === 'economy' && (
            <>
              {/* Shortage & Space Warnings */}
              {(settlement.shortages.length > 0 || isSpaceTight) && (
                <section className="obs-card space-y-2 rounded-lg border-[#f87171]/50 p-3">
                  <h3 className="text-xs font-semibold text-[#f87171]">⚠️ Engpässe & Warnungen</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {settlement.shortages.map((sh) => (
                      <span
                        key={sh}
                        className="rounded-md border border-[#f87171]/45 bg-[#f87171]/15 px-2 py-0.5 text-xs font-medium text-[#eef4fa]"
                      >
                        {sh}
                      </span>
                    ))}
                    {isSpaceTight && (
                      <span className="rounded-md border border-[#f5b942]/45 bg-[#f5b942]/15 px-2 py-0.5 text-xs font-medium text-[#f5b942]">
                        📐 Bauplatz knapp ({space.free} frei)
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#93a4b8]">
                    Passende Rohstoff-, Tier- oder Stadt-Erweiterungs-Karten helfen sofort.
                  </p>
                </section>
              )}

              {/* Cooling & Spoilage Status */}
              {(settlement.coolingActive || settlement.lastSpoiledFood > 0) && (
                <div className="flex flex-wrap gap-1.5">
                  {settlement.coolingActive && (
                    <span className="rounded-md border border-[#67d4f1]/45 bg-[#67d4f1]/12 px-2.5 py-1 text-xs font-medium text-[#67d4f1]">
                      ❄️ Wasser-Kühlung aktiv
                    </span>
                  )}
                  {settlement.lastSpoiledFood > 0 && (
                    <span
                      className="cursor-help rounded-md border border-[#f5b942]/45 bg-[#f5b942]/12 px-2.5 py-1 text-xs font-medium text-[#f5b942]"
                      title="Salz & Keramik schützen vor Verderb!"
                    >
                      🍂 Verderb: −{Math.round(settlement.lastSpoiledFood)} Nahrung/Jahr
                    </span>
                  )}
                </div>
              )}

              {/* Base Stockpile */}
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#eef4fa]">
                  <Package className="h-3.5 w-3.5 text-[#f5b942]" />
                  <span>Basis-Lagerbestand</span>
                </h3>
                <div className="grid grid-cols-5 gap-1.5 text-center">
                  {[
                    { label: 'Nahrung', icon: '🫐', val: settlement.stockpile.food },
                    { label: 'Holz', icon: '🪵', val: settlement.stockpile.wood },
                    { label: 'Stein', icon: '🪨', val: settlement.stockpile.stone },
                    { label: 'Metall', icon: '⚙️', val: settlement.stockpile.metal },
                    { label: 'Wissen', icon: '📜', val: settlement.stockpile.knowledge },
                  ].map((s) => (
                    <div
                      key={s.label}
                      title={s.label}
                      className="obs-card rounded-lg px-1 py-2"
                    >
                      <div className="text-sm leading-none">{s.icon}</div>
                      <div className="font-display mt-1 text-xs font-semibold tabular-nums text-[#eef4fa]">
                        {Math.floor(s.val)}
                      </div>
                      <div className="truncate text-xs text-[#93a4b8]">{s.label}</div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Grouped Goods Warehouse */}
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#eef4fa]">
                  <Package className="h-3.5 w-3.5 text-[#67d4f1]" />
                  <span>Warenlager</span>
                </h3>
                {stockedByCategory.length === 0 ? (
                  <p className="obs-card rounded-lg p-3 text-xs text-[#93a4b8]">
                    Noch keine Waren eingelagert.
                  </p>
                ) : (
                  stockedByCategory.map(({ cat, goods }) => (
                    <details
                      key={cat}
                      open
                      className="obs-card rounded-lg px-3 py-2"
                    >
                      <summary className="cursor-pointer select-none text-xs font-semibold text-[#eef4fa]">
                        {GOOD_CATEGORY_LABELS[cat].icon} {GOOD_CATEGORY_LABELS[cat].label}{' '}
                        <span className="font-display tabular-nums text-[#93a4b8]">({goods.length})</span>
                      </summary>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {goods.map(({ meta, qty }) => (
                          <span
                            key={meta.id}
                            title={meta.label}
                            className="inline-flex items-center gap-1 rounded-md border border-[#2a384a] bg-[#0b0f14]/65 px-2 py-0.5 text-xs"
                          >
                            <span>{meta.icon}</span>
                            <span className="text-[#eef4fa]">{meta.label}</span>
                            <span className="font-display font-semibold tabular-nums text-[#f5b942]">
                              {Math.round(qty)}
                            </span>
                          </span>
                        ))}
                      </div>
                    </details>
                  ))
                )}
              </section>

              {/* Domesticated Species (Civ-wide) */}
              {civ && civ.domesticatedSpecies.length > 0 && (
                <section className="obs-card space-y-2 rounded-lg p-3">
                  <h3 className="text-xs font-semibold text-[#eef4fa]">🐾 Gezähmte Tierarten</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {civ.domesticatedSpecies.map((sp) => (
                      <span
                        key={sp}
                        className="rounded-md border border-[#34d399]/35 bg-[#34d399]/12 px-2 py-1 text-xs font-medium text-[#34d399]"
                      >
                        {SPECIES_BADGES[sp]}
                      </span>
                    ))}
                  </div>
                </section>
              )}

              {/* Intra-Civ Interne Logistik */}
              {(logisticsLog.length > 0 || activeLogisticsCarriers.length > 0) && (
                <section className="space-y-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#eef4fa]">
                    <span>🚚</span>
                    <span>Interne Logistik</span>
                  </h3>
                  {activeLogisticsCarriers.length > 0 && (
                    <div className="space-y-1">
                      {activeLogisticsCarriers.map((carrier) => {
                        const order = carrier.logisticsOrder!;
                        const gMeta = GOOD_BY_ID.get(order.good);
                        const fromSt = state.settlements.find((s) => s.id === order.fromSettlementId);
                        const toSt = state.settlements.find((s) => s.id === order.toSettlementId);
                        return (
                          <div
                            key={carrier.id}
                            className="obs-card flex items-center justify-between gap-2 rounded-lg border-[#67d4f1]/35 px-3 py-1.5 text-xs"
                          >
                            <span className="truncate text-[#eef4fa]">
                              🚚 {carrier.name}:{' '}
                              <span className="text-[#93a4b8]">
                                {order.phase === 'pickup'
                                  ? `holt bei ${fromSt?.name ?? '—'}`
                                  : `liefert nach ${toSt?.name ?? '—'}`}
                              </span>
                            </span>
                            <span className="font-display shrink-0 font-semibold tabular-nums text-[#67d4f1]">
                              {gMeta?.icon ?? '📦'} {order.amount > 0 ? `${order.amount}×` : gMeta?.label ?? order.good}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {logisticsLog.length > 0 && (
                    <div className="space-y-1.5">
                      {logisticsLog.slice(0, 6).map((entry, idx) => {
                        const gMeta = GOOD_BY_ID.get(entry.good);
                        const isIn = entry.direction === 'in';
                        return (
                          <div
                            key={`${entry.year}-${entry.good}-${idx}`}
                            className="obs-card flex items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-xs text-[#eef4fa]"
                          >
                            <span className="truncate">
                              <span className="font-display tabular-nums text-[#93a4b8]">J. {entry.year}</span>{' '}
                              <span className="text-[#93a4b8]">{isIn ? 'von' : 'an'}</span>{' '}
                              <span className="font-medium">{entry.otherSettlementName}</span>
                            </span>
                            <span
                              className={`font-display shrink-0 font-semibold tabular-nums ${
                                isIn ? 'text-[#34d399]' : 'text-[#f5b942]'
                              }`}
                            >
                              {isIn ? '+' : '−'}
                              {Math.round(entry.amount)}× {gMeta?.icon ?? '📦'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* Barter Trade Log */}
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#eef4fa]">
                  <Handshake className="h-3.5 w-3.5 text-[#67d4f1]" />
                  <span>Güter-Handelsbilanz</span>
                </h3>
                {settlement.tradeLog.length > 0 ? (
                  <div className="space-y-1.5">
                    {settlement.tradeLog
                      .slice(-6)
                      .reverse()
                      .map((t, idx) => (
                        <div
                          key={`${t.year}-${t.partnerCivId}-${idx}`}
                          className="obs-card flex flex-wrap items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs text-[#eef4fa]"
                        >
                          <span className="font-display tabular-nums text-[#93a4b8]">
                            J. {t.year}
                          </span>
                          <span className="font-medium text-[#eef4fa]">{t.partnerName}:</span>
                          <span className="font-display tabular-nums text-[#f87171]">
                            −{Math.round(t.exportedAmount)}×{' '}
                            {GOOD_BY_ID.get(t.exportedGood)?.icon ?? t.exportedGood}
                          </span>
                          <span className="text-[#93a4b8]">/</span>
                          <span className="font-display tabular-nums text-[#34d399]">
                            +{Math.round(t.importedAmount)}×{' '}
                            {GOOD_BY_ID.get(t.importedGood)?.icon ?? t.importedGood}
                          </span>
                        </div>
                      ))}
                  </div>
                ) : (
                  <p className="obs-card rounded-lg p-3 text-xs text-[#93a4b8]">
                    Noch keine Handelsgeschäfte verzeichnet.
                  </p>
                )}
              </section>
            </>
          )}

          {settlementTab === 'residents' && (
            <>
              {/* Role Breakdown */}
              {roleCounts.size > 0 && (
                <section className="obs-card space-y-2 rounded-lg p-3">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#eef4fa]">
                    <Users className="h-3.5 w-3.5 text-[#67d4f1]" />
                    <span>Berufe & Rollen</span>
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {Array.from(roleCounts.entries())
                      .sort((a, b) => b[1] - a[1])
                      .map(([role, count]) => (
                        <span
                          key={role}
                          className="inline-flex items-center gap-1.5 rounded-md border border-[#2a384a] bg-[#0b0f14]/65 px-2 py-0.5 text-xs text-[#eef4fa]"
                        >
                          <span>{ROLE_LABELS[role]}</span>
                          <span className="font-display font-semibold tabular-nums text-[#67d4f1]">
                            {count}
                          </span>
                        </span>
                      ))}
                  </div>
                </section>
              )}

              {/* Residents List */}
              <section className="space-y-2">
                <h3 className="text-xs font-semibold text-[#eef4fa]">
                  Bewohner ({localCitizens.length})
                </h3>
                {localCitizens.length === 0 ? (
                  <p className="obs-card rounded-lg p-3 text-xs text-[#93a4b8]">
                    Derzeit keine Bewohner in dieser Siedlung.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {localCitizens.map((c) => {
                      const happy = Math.round(c.needs.happiness);
                      const happyColor =
                        happy >= 70
                          ? 'text-[#34d399]'
                          : happy >= 42
                            ? 'text-[#f5b942]'
                            : 'text-[#f87171]';
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            onSelect({ kind: 'citizen', id: c.id });
                            onFlyTo(c.pos, 2.05);
                          }}
                          className="obs-card flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs transition hover:border-[#67d4f1]/60 cursor-pointer"
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            {c.isFavorite && (
                              <Star className="h-3.5 w-3.5 shrink-0 fill-[#f5b942] text-[#f5b942]" />
                            )}
                            {c.isHero && <span className="shrink-0 leading-none">🌟</span>}
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-[#eef4fa]">{c.name}</div>
                              <div className="truncate text-[#93a4b8]">
                                {ROLE_LABELS[c.role]} · {Math.floor(c.age)} J.
                              </div>
                            </div>
                          </div>
                          <span className={`font-display shrink-0 font-semibold tabular-nums ${happyColor}`}>
                            😊 {happy}%
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}

          {settlementTab === 'chronicle' && (
            <>
              <section className="obs-card grid grid-cols-2 gap-2 rounded-lg p-3 text-xs">
                <div>
                  <div className="text-[#93a4b8]">Gründung</div>
                  <div className="font-display mt-0.5 font-semibold tabular-nums text-[#eef4fa]">
                    Jahr {settlement.foundedYear}
                  </div>
                </div>
                <div>
                  <div className="text-[#93a4b8]">Stadtgebiet</div>
                  <div className="font-display mt-0.5 font-semibold tabular-nums text-[#eef4fa]">
                    {hexCount} 6-Eck{hexCount === 1 ? '' : 'e'} ({space.capacity} Platz)
                  </div>
                </div>
              </section>

              <ChronicleList title="Stadt-Chronik" entries={settlement.chronicle} />
            </>
          )}
        </div>
      </>
    );
  };

  const renderCiv = (civ: Civilization | undefined) => {
    if (!civ) {
      return <div className="p-4 text-xs text-[#93a4b8]">Volk nicht gefunden.</div>;
    }

    const civSettlements = state.settlements.filter((s) => s.civId === civ.id);
    const civColonies = state.colonies.filter((c) => c.civId === civ.id);
    const civCitizens = state.citizens.filter((c) => c.civId === civ.id);
    const civHeroes = civCitizens.filter((c) => c.isHero);
    const civSettlementIds = new Set(civSettlements.map((s) => s.id));
    const civMonuments = state.monuments.filter((m) => civSettlementIds.has(m.settlementId));
    const capitalSettlement = civSettlements.find((s) => s.isCapital) ?? civSettlements[0];
    const capitalTile = capitalSettlement ? state.tiles[capitalSettlement.tileId] : undefined;

    const epochName = EPOCH_NAMES[civ.epoch - 1] ?? `Epoche ${civ.epoch}`;
    const masteryCap = getMasteryCapForEpoch(civ.epoch);
    const civActiveDecrees = state.activeDecrees.filter(
      (d) => d.civId === null || d.civId === civ.id,
    );
    const ownedArtifacts = state.artifacts.filter(
      (a) => a.ownerCivId === civ.id && a.holderKind !== 'dropped',
    );
    const civEffectiveInt = Math.round(
      civ.intelligence + getArtifactBonusesForCiv(state, civ).intelligenceBonus,
    );
    const civRelations = state.diplomacy.filter(
      (r) => r.civAId === civ.id || r.civBId === civ.id,
    );
    const civMyth = civ.mythId ? state.myths.find((m) => m.id === civ.mythId) ?? null : null;
    const civWonders = state.wonders.filter((w) => w.civId === civ.id);
    const civMasterworks = state.masterworks.filter((m) => m.civId === civ.id);
    const co2Net = civ.annualCo2Net;
    const co2Text =
      co2Net > 0.05
        ? `+${co2Net.toFixed(1)} ppm/J`
        : co2Net < -0.05
          ? `−${Math.abs(co2Net).toFixed(1)} ppm/J`
          : '±0.0 ppm/J';
    const co2BadgeClass =
      co2Net >= 10
        ? 'border-[#f87171]/50 bg-[#f87171]/15 text-[#f87171]'
        : co2Net > 0.05
          ? 'border-[#f5b942]/50 bg-[#f5b942]/15 text-[#f5b942]'
          : 'border-[#34d399]/50 bg-[#34d399]/15 text-[#34d399]';

    return (
      <>
        {/* Fixed Header */}
        <div className="shrink-0 border-b border-[#2a384a] px-3.5 py-3">
          <div className="flex items-start justify-between gap-1.5">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <span
                className="h-3.5 w-3.5 shrink-0 rounded-full ring-2 ring-[#eef4fa]/25"
                style={{ backgroundColor: civ.color }}
              />
              <InlineEditableTitle
                value={civ.name}
                onCommit={(name) => onRename(selection, name)}
              />
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {capitalTile && (
                <button
                  type="button"
                  onClick={() => onFlyTo(capitalTile.center, 15.5)}
                  className="rounded-lg border border-[#2a384a] bg-[#1a2330] p-1.5 text-[#67d4f1] transition hover:border-[#67d4f1]/60 hover:bg-[#67d4f1]/15 cursor-pointer"
                  title="Zur Hauptstadt fliegen"
                >
                  <Navigation className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-[#93a4b8] transition hover:bg-[#1a2330] hover:text-[#eef4fa] cursor-pointer"
                title="Schließen (ESC)"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="rounded-full border border-[#67d4f1]/40 bg-[#67d4f1]/12 px-2.5 py-0.5 font-semibold text-[#67d4f1]">
              Epoche {civ.epoch}: {epochName}
            </span>
            <span
              className="font-display rounded-full border border-[#f5b942]/45 bg-[#f5b942]/12 px-2.5 py-0.5 font-semibold tabular-nums text-[#f5b942]"
              title="Weltpunkte pro Jahr aus Bevölkerungsgröße, Zufriedenheit, Epoche & Zuneigung"
            >
              +{civ.pointsPerYear.toFixed(1)} ⚡/J
            </span>
            <span className="font-display rounded-full border border-[#2a384a] bg-[#0b0f14]/60 px-2 py-0.5 tabular-nums text-[#93a4b8]">
              Seit J. {civ.foundedYear} · {civCitizens.length} Ew.
            </span>
            {civ.isAlien && (
              <span
                className={`rounded-full border px-2 py-0.5 font-semibold ${
                  civ.alienStance === 'hostile'
                    ? 'border-[#f87171]/50 bg-[#f87171]/15 text-[#f87171]'
                    : 'border-[#67d4f1]/50 bg-[#67d4f1]/15 text-[#67d4f1]'
                }`}
              >
                🛸 Alien-Volk ({civ.alienStance === 'hostile' ? 'Feindselig' : 'Freundlich'})
              </span>
            )}
          </div>
        </div>

        {/* Sticky Tab Bar */}
        <TabBar<CivTab>
          active={civTab}
          onChange={setCivTab}
          tabs={[
            { id: 'overview', label: 'Übersicht' },
            { id: 'mastery', label: 'Meisterschaft' },
            { id: 'culture', label: 'Kultur' },
            { id: 'cities', label: 'Städte', badge: civSettlements.length + civColonies.length },
          ]}
        />

        {/* Scrollable Body */}
        <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5">
          {civTab === 'overview' && (
            <>
              {/* Epoch, Intelligence, Devotion & CO2 */}
              <section className="obs-card space-y-3 rounded-lg p-3">
                <MeterBar
                  label={`Epochen-Fortschritt (${epochName})`}
                  value={civ.epochProgress}
                  colorClass="bg-[#67d4f1]"
                />

                {civ.epochBlockers.length > 0 && (
                  <div className="rounded-md border border-[#67d4f1]/35 bg-[#0b0f14]/65 p-2.5">
                    <div className="mb-1 text-xs font-semibold text-[#67d4f1]">
                      🚪 Epochen-Tore zu Epoche {civ.epoch + 1}
                    </div>
                    <ul className="space-y-1">
                      {civ.epochBlockers.map((b) => (
                        <li key={b} className="flex items-start gap-1.5 text-xs text-[#eef4fa]">
                          <span className="text-[#67d4f1]">☐</span>
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <MeterBar
                  label="Kollektive Intelligenz"
                  value={civ.intelligence}
                  colorClass="bg-[#67d4f1]"
                  valueText={`${Math.round(civ.intelligence)} / 100`}
                />
                <MeterBar
                  label="Zuneigung zum Weltgeist"
                  value={civ.devotion}
                  colorClass="bg-[#f5b942]"
                  valueText={`${Math.round(civ.devotion)} / 100`}
                />

                {civ.devotionReasons.length > 0 && (
                  <div className="space-y-1.5 border-t border-[#2a384a]/70 pt-2">
                    <div className="text-xs font-medium text-[#93a4b8]">Jüngste Eindrücke</div>
                    <div className="flex flex-wrap gap-1.5">
                      {civ.devotionReasons.map((r, idx) => (
                        <span
                          key={`${r.label}-${idx}`}
                          className={`font-display rounded-md px-2 py-0.5 text-xs font-medium tabular-nums ${
                            r.delta >= 0
                              ? 'bg-[#f5b942]/15 text-[#f5b942]'
                              : 'bg-[#f87171]/15 text-[#f87171]'
                          }`}
                        >
                          {r.label} {r.delta >= 0 ? `+${r.delta}` : r.delta}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 rounded-md border border-[#2a384a] bg-[#0b0f14]/65 px-2.5 py-1.5 text-xs">
                  <span className="flex items-center gap-1.5 text-[#93a4b8]">
                    <span>🌿</span>
                    <span>Öko-/CO₂-Bilanz</span>
                  </span>
                  <span
                    className={`font-display rounded-full border px-2 py-0.5 text-xs font-semibold tabular-nums ${co2BadgeClass}`}
                    title="Jährlicher Netto-CO₂-Ausstoß (+) bzw. CO₂-Abbau (−) dieses Volkes"
                  >
                    {co2Text}
                  </span>
                </div>
              </section>

              {/* Card Discovery & Hoarded Cards */}
              <section className="obs-card space-y-2.5 rounded-lg p-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <h3 className="font-semibold text-[#eef4fa]">🃏 Karten-Entdeckung</h3>
                  {civ.sacrificesCount > 0 && (
                    <span className="font-display font-semibold tabular-nums text-[#f5b942]">
                      ✨ {civ.sacrificesCount}× geopfert
                    </span>
                  )}
                </div>
                <div title="Wächst durch Ressourcen-Abbau & Forschung — im Schnitt alle ~5 Jahre eine Epochen-Karte!">
                  <MeterBar
                    label="Fortschritt zur nächsten Epochen-Karte"
                    value={civ.cardDiscoveryProgress}
                    colorClass="bg-[#67d4f1]"
                    valueText={`${Math.floor(civ.cardDiscoveryProgress)} %`}
                  />
                </div>

                {civ.heldCardIds.length > 0 ? (
                  <div className="space-y-2">
                    {civ.heldCardIds.map((cardId, idx) => {
                      const card = FATE_CARD_BY_ID.get(cardId);
                      if (!card) return null;
                      const style = getCardStyle(card);
                      return (
                        <div
                          key={`${cardId}-${idx}`}
                          className={`flex items-center justify-between gap-2 rounded-lg border ${style.borderClass} bg-[#0b0f14]/75 px-2.5 py-2`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="text-base">{card.icon}</span>
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-[#eef4fa]">
                                {card.label}
                              </div>
                              <span
                                className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${style.badgeClass}`}
                                title={style.label}
                              >
                                {style.badge}
                              </span>
                            </div>
                          </div>
                          <span className="shrink-0 text-right text-xs font-semibold text-[#f5b942]">
                            {civ.devotion >= 75
                              ? 'Opfert bald! ✨'
                              : civ.devotion >= 60
                                ? 'Opfer möglich'
                                : `${Math.round(civ.devotion)}/60 Zuneigung`}
                          </span>
                        </div>
                      );
                    })}
                    <p className="text-xs leading-snug text-[#93a4b8]">
                      Ab <strong className="text-[#eef4fa]">60 Zuneigung</strong> opfert dir {civ.name}{' '}
                      gehortete Karten (ab 75 sofort, ab 85 oft ✨ geweiht). Gehortet seit{' '}
                      {civ.heldCardYears} Jahr(en) — nach 8 Jahren nutzt das Volk die Karte selbst.
                    </p>
                  </div>
                ) : (
                  <p className="text-xs leading-snug text-[#93a4b8]">
                    Noch keine Karte gehortet — Abbau, Bauen, Handwerk & Ausgrabungen füllen den
                    Balken. Ab 72 Zuneigung opfert das Volk zudem überschüssige Vorräte (+10 ⚡).
                  </p>
                )}
              </section>

              {/* Active Decrees */}
              <section className="obs-card space-y-2.5 rounded-lg p-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#eef4fa]">
                    <ScrollText className="h-3.5 w-3.5 text-[#67d4f1]" />
                    <span>Aktive Fügungen ({civActiveDecrees.length})</span>
                  </h3>
                  {onOpenDecrees && (
                    <button
                      type="button"
                      onClick={() => onOpenDecrees(civ.id)}
                      className="rounded-md border border-[#67d4f1]/45 bg-[#67d4f1]/12 px-2.5 py-1 text-xs font-semibold text-[#67d4f1] transition hover:bg-[#67d4f1]/22 cursor-pointer"
                    >
                      Verwalten
                    </button>
                  )}
                </div>

                {civActiveDecrees.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {civActiveDecrees.map((dec) => {
                      const meta = DECREE_BY_ID.get(dec.id);
                      if (!meta) return null;
                      return (
                        <span
                          key={`${dec.id}-${dec.civId ?? 'global'}`}
                          title={`${meta.summary} (${meta.pros} · ${meta.cons})`}
                          className="inline-flex cursor-help items-center gap-1.5 rounded-md border border-[#2a384a] bg-[#0b0f14]/65 px-2 py-1 text-xs font-medium text-[#eef4fa]"
                        >
                          <span>{meta.icon}</span>
                          <span>{meta.label.replace(/^Fügung (der|des) /, '')}</span>
                          <span className="text-[#93a4b8]">
                            {dec.civId === null ? '🌍' : 'Volk'}
                          </span>
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-[#93a4b8]">
                    Keine aktiven Fügungen für {civ.name}.
                  </p>
                )}
              </section>

              {/* Diplomacy Matrix */}
              <section className="obs-card space-y-2.5 rounded-lg p-3">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#eef4fa]">
                  <Handshake className="h-3.5 w-3.5 text-[#67d4f1]" />
                  <span>Diplomatie ({civRelations.length})</span>
                </h3>
                {civRelations.length > 0 ? (
                  <div className="space-y-2">
                    {civRelations.map((rel) => {
                      const partnerId = rel.civAId === civ.id ? rel.civBId : rel.civAId;
                      const partner = state.civilizations.find((c) => c.id === partnerId);
                      if (!partner) return null;
                      const statusMeta = DIPLOMACY_STATUS_META[rel.status];

                      return (
                        <div
                          key={`${rel.civAId}-${rel.civBId}`}
                          className="rounded-lg border border-[#2a384a] bg-[#0b0f14]/65 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => onSelect({ kind: 'civ', id: partner.id })}
                              className="flex min-w-0 items-center gap-1.5 text-left font-semibold text-[#eef4fa] transition hover:text-[#67d4f1] cursor-pointer"
                            >
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: partner.color }}
                              />
                              <span className="truncate">{partner.name}</span>
                            </button>
                            <span
                              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${statusMeta.colorClass}`}
                            >
                              <span>{statusMeta.icon}</span>
                              <span>{statusMeta.label}</span>
                            </span>
                          </div>

                          <div className="font-display mt-1.5 flex items-center justify-between text-xs tabular-nums text-[#93a4b8]">
                            <span>
                              Beziehung:{' '}
                              <strong
                                className={
                                  rel.score >= 20
                                    ? 'text-[#34d399]'
                                    : rel.score <= -20
                                      ? 'text-[#f87171]'
                                      : 'text-[#eef4fa]'
                                }
                              >
                                {rel.score > 0 ? `+${rel.score}` : rel.score}
                              </strong>
                            </span>
                            <span className="flex items-center gap-2.5">
                              <span title="Erfolgreiche Handelsreisen">⚖️ {rel.tradesCount}</span>
                              <span title="Scharmützel / Grenzkonflikte">⚔️ {rel.skirmishesCount}</span>
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-[#93a4b8]">
                    Noch keine diplomatischen Kontakte zu anderen Völkern.
                  </p>
                )}
              </section>

              {/* Everyday Items & Domesticated Species */}
              <section className="obs-card space-y-2.5 rounded-lg p-3">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#eef4fa]">
                  <Sparkles className="h-3.5 w-3.5 text-[#f5b942]" />
                  <span>Alltags-Gaben & Tierzucht</span>
                </h3>
                {civ.knownItems.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {civ.knownItems.map((itemId) => {
                      const meta = ITEM_META[itemId];
                      return (
                        <span
                          key={itemId}
                          title={meta.desc}
                          className="inline-flex cursor-help items-center gap-1 rounded-md border border-[#f5b942]/35 bg-[#f5b942]/10 px-2 py-1 text-xs font-medium text-[#f5b942]"
                        >
                          <span>{meta.icon}</span>
                          <span>{meta.label}</span>
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-[#93a4b8]">
                    Noch keine Alltags-Gaben bekannt. Schenke Feuerstein, Spitzhacke oder Esel.
                  </p>
                )}

                {civ.domesticatedSpecies.length > 0 && (
                  <div className="space-y-1.5 border-t border-[#2a384a]/70 pt-2">
                    <div className="text-xs font-medium text-[#93a4b8]">🐾 Gezähmte Tierarten</div>
                    <div className="flex flex-wrap gap-1.5">
                      {civ.domesticatedSpecies.map((sp) => (
                        <span
                          key={sp}
                          className="rounded-md border border-[#34d399]/35 bg-[#34d399]/12 px-2 py-1 text-xs font-medium text-[#34d399]"
                        >
                          {SPECIES_BADGES[sp]}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            </>
          )}

          {civTab === 'mastery' && (
            <>
              <section className="obs-card space-y-1.5 rounded-lg p-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#eef4fa]">🎓 Handwerks-Meisterschaft</span>
                  <span
                    className="font-display rounded-full border border-[#67d4f1]/40 bg-[#67d4f1]/12 px-2.5 py-0.5 font-semibold tabular-nums text-[#67d4f1]"
                    title="Jede Epoche begrenzt, wie weit ein Volk seine Handwerke meistern kann — erst die nächste Epoche hebt das Limit."
                  >
                    Ep.-{civ.epoch}-Limit: {masteryCap} %
                  </span>
                </div>
                {civ.failedProductions > 0 && (
                  <p className="text-xs text-[#93a4b8]">
                    Lernkurve: {civ.failedProductions} frühe Fehlversuche gemeistert
                  </p>
                )}
              </section>

              <div className="space-y-2.5">
                {MASTERY_DOMAINS.map((d) => {
                  const skill = civ.mastery[d.id] ?? 0;
                  const stage = getMasteryStageLabel(skill);
                  const pct = Math.max(0, Math.min(100, skill));
                  return (
                    <div key={d.id} className="space-y-2">
                      {d.id === MASTERY_DOMAINS[0].id && (
                        <div className="text-xs font-semibold text-[#34d399]">
                          🌍 Erde ({MASTERY_DOMAINS.length - STAR_MASTERY_IDS.length})
                        </div>
                      )}
                      {d.id === STAR_MASTERY_IDS[0] && (
                        <div className="border-t border-[#2a384a] pt-3 text-xs font-semibold text-[#67d4f1]">
                          🚀 Sterne ({STAR_MASTERY_IDS.length})
                        </div>
                      )}
                      <div className="obs-card space-y-2 rounded-lg p-2.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-medium text-[#eef4fa]">
                            {d.icon} {d.label}
                          </span>
                          <span className="flex shrink-0 items-center gap-1.5">
                            <span className="font-display font-semibold tabular-nums text-[#eef4fa]">
                              {Math.round(skill)}%
                            </span>
                            <span
                              className={`font-display rounded-full border px-2 py-0.5 text-xs font-semibold tabular-nums ${stage.colorClass}`}
                            >
                              {getMasteryEfficiency(skill).toFixed(2)}× {stage.label}
                            </span>
                          </span>
                        </div>

                        <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-[#0b0f14]/90 ring-1 ring-[#2a384a]/70">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              skill >= masteryCap ? 'bg-[#34d399]' : 'bg-[#67d4f1]'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                          {masteryCap < 100 && (
                            <div
                              className="absolute top-0 h-full w-0.5 bg-[#f5b942]"
                              style={{ left: `${masteryCap}%` }}
                              title={`Epochen-Limit: ${masteryCap}%`}
                            />
                          )}
                        </div>

                        <div className="flex flex-wrap gap-1">
                          {d.tiers.map((t) => {
                            const unlocked = skill >= t.threshold;
                            return (
                              <span
                                key={t.label}
                                title={t.unlockDesc}
                                className={`cursor-help rounded-md px-2 py-0.5 text-xs font-medium ${
                                  unlocked
                                    ? 'bg-[#34d399]/15 text-[#34d399]'
                                    : 'bg-[#0b0f14]/70 text-[#93a4b8]'
                                }`}
                              >
                                {t.label} {unlocked ? '✓' : `🔒${t.threshold}%`}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {civTab === 'culture' && (
            <>
              {/* 4-Axis Culture Compass */}
              <section className="obs-card space-y-2.5 rounded-lg p-3">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#eef4fa]">
                  <Compass className="h-3.5 w-3.5 text-[#67d4f1]" />
                  <span>Kultur-Kompass</span>
                </h3>
                <CultureAxisBar
                  leftLabel="Industrie"
                  rightLabel="Ökologie"
                  value={civ.culture.ecology}
                />
                <CultureAxisBar
                  leftLabel="Individuum"
                  rightLabel="Kollektiv"
                  value={civ.culture.collective}
                />
                <CultureAxisBar
                  leftLabel="Tradition"
                  rightLabel="Wissenschaft"
                  value={civ.culture.science}
                />
                <CultureAxisBar
                  leftLabel="Expansion"
                  rightLabel="Kooperation"
                  value={civ.culture.cooperation}
                />
              </section>

              {/* Worldview: Myth / Religion / Philosophy */}
              <section className="obs-card space-y-2.5 rounded-lg p-3">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#eef4fa]">
                  <span>🕯️</span>
                  <span>Weltbild</span>
                </h3>
                {civMyth ? (
                  <div className="space-y-2 rounded-lg border border-[#2a384a] bg-[#0b0f14]/65 p-2.5">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#67d4f1]/40 bg-[#67d4f1]/12 text-lg leading-none">
                        {civMyth.icon}
                      </span>
                      <div className="min-w-0">
                        <div className="font-display truncate text-sm font-semibold text-[#eef4fa]">
                          {civMyth.name}
                        </div>
                        <span className="text-xs font-medium text-[#67d4f1]">
                          {MYTH_KIND_LABELS[civMyth.kind]} · Jahr {civMyth.foundedYear}
                        </span>
                      </div>
                    </div>
                    <p className="text-xs leading-snug text-[#93a4b8]">{civMyth.originReason}</p>
                    <div className="rounded-md border border-[#34d399]/35 bg-[#34d399]/10 px-2.5 py-1.5 text-xs font-medium text-[#34d399]">
                      {civMyth.bonusSummary}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[#93a4b8]">
                    Noch kein gefestigtes Weltbild entstanden — Mythen, Religionen und Philosophien
                    erwachsen aus Wahrzeichen, Artefakten oder Aufklärung.
                  </p>
                )}
              </section>

              {/* Unique Artifacts & Reverse Engineering */}
              <section className="obs-card space-y-2.5 rounded-lg p-3">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#eef4fa]">
                  <Crown className="h-3.5 w-3.5 text-[#f5b942]" />
                  <span>Artefakte & Teil-Forschung</span>
                </h3>

                {ownedArtifacts.length > 0 ? (
                  <div className="space-y-2">
                    {ownedArtifacts.map((art) => {
                      const meta = ARTIFACT_BY_ID.get(art.id);
                      if (!meta) return null;
                      const carrier =
                        art.holderKind === 'citizen' && art.holderCitizenId !== null
                          ? state.citizens.find((c) => c.id === art.holderCitizenId) ?? null
                          : null;
                      const unlocked = civ.derivedTechs.includes(art.id);
                      const pct = unlocked ? 100 : art.researchByCiv[civ.id] ?? 0;
                      const meetsInt = civEffectiveInt >= meta.requiredIntelligence;

                      return (
                        <div
                          key={art.id}
                          className="space-y-2 rounded-lg border border-[#f5b942]/45 bg-[#0b0f14]/70 p-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="text-lg leading-none">{meta.icon}</span>
                              <div className="min-w-0">
                                <div className="truncate text-xs font-semibold text-[#eef4fa]">
                                  {meta.label}
                                </div>
                                <div className="text-xs leading-snug text-[#93a4b8]">
                                  {getOriginalPowerText(meta)}
                                </div>
                              </div>
                            </div>
                            {carrier && (
                              <button
                                type="button"
                                onClick={() => {
                                  onSelect({ kind: 'citizen', id: carrier.id });
                                  onFlyTo(carrier.pos, 14.5);
                                }}
                                className="shrink-0 rounded-md border border-[#f5b942]/45 bg-[#f5b942]/12 px-2 py-0.5 text-xs font-semibold text-[#f5b942] transition hover:bg-[#f5b942]/22 cursor-pointer"
                                title={`Träger: ${carrier.name}`}
                              >
                                {carrier.name.split(' ')[0]}
                              </button>
                            )}
                          </div>

                          <MeterBar
                            label={`🔬 ${meta.derivedTechName}`}
                            value={pct}
                            colorClass={unlocked ? 'bg-[#34d399]' : 'bg-[#67d4f1]'}
                            valueText={
                              unlocked
                                ? '100 % ✓'
                                : meetsInt
                                  ? `${Math.round(pct)} %`
                                  : `Int. ${civEffectiveInt}/${meta.requiredIntelligence}`
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-[#93a4b8]">
                    Besitzt derzeit kein legendäres Original-Artefakt.
                  </p>
                )}

                {civ.derivedTechs.length > 0 && (
                  <div className="space-y-1.5 border-t border-[#2a384a]/70 pt-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#67d4f1]">
                      <FlaskConical className="h-3.5 w-3.5" />
                      <span>Entschlüsselte Teil-Technologien</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {civ.derivedTechs.map((artId) => {
                        const meta = ARTIFACT_BY_ID.get(artId);
                        if (!meta) return null;
                        return (
                          <span
                            key={artId}
                            title={`${meta.derivedTechName}: ${meta.derivedSummary}`}
                            className="inline-flex cursor-help items-center gap-1 rounded-md border border-[#67d4f1]/40 bg-[#67d4f1]/12 px-2 py-1 text-xs font-medium text-[#eef4fa]"
                          >
                            <span>{meta.icon}</span>
                            <span>{meta.derivedTechName}</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

                {(civ.alienTechs.length > 0 || civ.meteorTechs.length > 0) && (
                  <div className="space-y-1.5 border-t border-[#2a384a]/70 pt-2">
                    <div className="text-xs font-semibold text-[#67d4f1]">
                      🛸 Alien- & Meteor-Technologien
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {civ.alienTechs.map((tech) => (
                        <span
                          key={`alien-${tech}`}
                          className="inline-flex items-center gap-1 rounded-md border border-[#67d4f1]/40 bg-[#67d4f1]/12 px-2 py-1 text-xs font-medium text-[#67d4f1]"
                        >
                          <span>🛸</span>
                          <span>{tech}</span>
                        </span>
                      ))}
                      {civ.meteorTechs.map((tech) => (
                        <span
                          key={`meteor-${tech}`}
                          className="inline-flex items-center gap-1 rounded-md border border-[#f5b942]/40 bg-[#f5b942]/12 px-2 py-1 text-xs font-medium text-[#f5b942]"
                        >
                          <span>☄️</span>
                          <span>{tech}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* Heroes & Monuments */}
              {(civHeroes.length > 0 || civMonuments.length > 0) && (
                <section className="obs-card space-y-2.5 rounded-lg p-3">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#eef4fa]">
                    <span>🌟</span>
                    <span>Helden & Denkmäler ({civHeroes.length + civMonuments.length})</span>
                  </h3>

                  {civHeroes.length > 0 && (
                    <div className="space-y-1.5">
                      {civHeroes.map((hero) => (
                        <button
                          key={hero.id}
                          type="button"
                          onClick={() => {
                            onSelect({ kind: 'citizen', id: hero.id });
                            onFlyTo(hero.pos, 2.05);
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#f5b942]/40 bg-[#0b0f14]/65 px-2.5 py-2 text-left text-xs transition hover:border-[#f5b942]/75 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-[#f5b942]">
                              🌟 {hero.name}
                            </div>
                            <div className="truncate text-[#93a4b8]">
                              {hero.heroTitle || ROLE_LABELS[hero.role]}
                            </div>
                          </div>
                          <Navigation className="h-3.5 w-3.5 shrink-0 text-[#67d4f1]" />
                        </button>
                      ))}
                    </div>
                  )}

                  {civMonuments.length > 0 && (
                    <div className="space-y-1.5">
                      {civMonuments.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[#2a384a] bg-[#0b0f14]/65 px-2.5 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-[#eef4fa]">
                              🗽 {m.heroName}
                            </div>
                            <div className="truncate text-[#93a4b8]">{m.heroTitle}</div>
                          </div>
                          <span className="font-display shrink-0 tabular-nums text-[#93a4b8]">
                            J. {m.yearBuilt}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Wonders & Masterworks */}
              <section className="obs-card space-y-2.5 rounded-lg p-3">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#eef4fa]">
                  <span>🏛️</span>
                  <span>
                    Weltwunder & Meisterwerke ({civWonders.length + civMasterworks.length})
                  </span>
                </h3>

                {civWonders.length > 0 && (
                  <div className="space-y-2">
                    {civWonders.map((wonder) => {
                      const meta = WONDER_BY_ID.get(wonder.id);
                      if (!meta) return null;
                      const completed = wonder.progress >= 100;
                      const pct = Math.max(0, Math.min(100, Math.round(wonder.progress)));
                      const wTile = state.tiles[wonder.tileId];
                      return (
                        <button
                          key={wonder.id}
                          type="button"
                          onClick={() => {
                            onSelect({ kind: 'tile', id: wonder.tileId });
                            onFlyTo(wTile ? wTile.center : wonder.pos, 14.5);
                          }}
                          className={`w-full space-y-2 rounded-lg border bg-[#0b0f14]/70 p-2.5 text-left transition cursor-pointer ${
                            completed
                              ? 'border-[#f5b942]/55 hover:border-[#f5b942]'
                              : 'border-[#67d4f1]/45 hover:border-[#67d4f1]'
                          }`}
                          title="Klicken, um zum Weltwunder auf dem Planeten zu fliegen"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="text-lg leading-none">{meta.icon}</span>
                              <div className="min-w-0">
                                <div className="truncate text-xs font-semibold text-[#eef4fa]">
                                  {meta.label}
                                </div>
                                <div className="text-xs leading-snug text-[#93a4b8]">
                                  {meta.summary}
                                </div>
                              </div>
                            </div>
                            <Navigation className="h-3.5 w-3.5 shrink-0 text-[#67d4f1]" />
                          </div>
                          <MeterBar
                            label={
                              completed
                                ? `Vollendet Jahr ${wonder.completedYear ?? state.year}`
                                : 'Im Bau'
                            }
                            value={pct}
                            colorClass={completed ? 'bg-[#f5b942]' : 'bg-[#67d4f1]'}
                            valueText={completed ? '100 % ✓' : `${pct} %`}
                          />
                        </button>
                      );
                    })}
                  </div>
                )}

                {civMasterworks.length > 0 && (
                  <div className="space-y-1.5">
                    {civMasterworks.map((mw) => (
                      <div
                        key={mw.id}
                        className="flex items-start gap-2 rounded-lg border border-[#f5b942]/35 bg-[#0b0f14]/65 px-2.5 py-2 text-xs"
                      >
                        <span className="text-base leading-none">{mw.icon}</span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold text-[#f5b942]">{mw.name}</div>
                          <div className="text-xs text-[#93a4b8]">
                            von {mw.creatorName} · Jahr {mw.yearCreated}
                          </div>
                          <div className="mt-0.5 text-xs text-[#34d399]">{mw.bonusDesc}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {civWonders.length === 0 && civMasterworks.length === 0 && (
                  <p className="text-xs text-[#93a4b8]">
                    Noch keine Weltwunder oder Meisterwerke — wachsende Städte und seltene Genies
                    erschaffen bleibende Vermächtnisse.
                  </p>
                )}
              </section>
            </>
          )}

          {civTab === 'cities' && (
            <>
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#eef4fa]">
                  <Home className="h-3.5 w-3.5 text-[#34d399]" />
                  <span>
                    Siedlungen ({civSettlements.length}) · {civCitizens.length} Bewohner
                  </span>
                </h3>
                {civSettlements.length === 0 ? (
                  <p className="obs-card rounded-lg p-3 text-xs text-[#93a4b8]">
                    Dieses Volk besitzt derzeit keine Siedlungen.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {civSettlements.map((st) => {
                      const pop = state.citizens.filter((c) => c.settlementId === st.id).length;
                      const sTile = state.tiles[st.tileId];
                      const sp = getSettlementSpaceUsage(state, st);
                      const tight = sp.free <= 3;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => {
                            onSelect({ kind: 'settlement', id: st.id });
                            if (sTile) onFlyTo(sTile.center, 2.35);
                          }}
                          className="obs-card flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-xs transition hover:border-[#67d4f1]/60 cursor-pointer"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="font-display truncate text-sm font-semibold text-[#eef4fa]">
                              {st.name}
                              {st.isCapital ? ' ★' : ''}
                            </div>
                            <div className="font-display flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums text-[#93a4b8]">
                              <span>Stufe {st.level}</span>
                              <span>{pop} Ew.</span>
                              <span>😊 {Math.round(st.happiness)}%</span>
                              <span className={tight ? 'font-semibold text-[#f5b942]' : ''}>
                                📐 {sp.used}/{sp.capacity}
                              </span>
                            </div>
                          </div>
                          <Navigation className="h-3.5 w-3.5 shrink-0 text-[#67d4f1]" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Offworld Colonies of this Civ */}
              {civColonies.length > 0 && (
                <section className="space-y-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#eef4fa]">
                    <span>🌕</span>
                    <span>Weltraum-Kolonien ({civColonies.length})</span>
                  </h3>
                  <div className="space-y-2">
                    {civColonies.map((col) => {
                      const tier = COLONY_TIER_META[col.tier];
                      return (
                        <div key={col.id} className="obs-card space-y-2 rounded-lg border-[#67d4f1]/40 p-3 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-display truncate text-sm font-semibold text-[#eef4fa]">
                                {col.name}
                              </div>
                              <div className="text-[#67d4f1]">
                                {tier.icon} {tier.label} · seit Jahr {col.foundedYear}
                              </div>
                            </div>
                            <span className="font-display shrink-0 font-semibold tabular-nums text-[#eef4fa]">
                              👥 {col.population}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <MeterBar label="🫁 Lebenserh." value={col.lifeSupport} />
                            <MeterBar label="🙂 Moral" value={col.morale} />
                          </div>
                          <div className="font-display text-xs tabular-nums text-[#93a4b8]">
                            Abgebaut: ⚡ {Math.floor(col.he3Harvested)} He-3 · 🔩{' '}
                            {Math.floor(col.titaniumHarvested)} Titan
                          </div>
                          {col.shortages.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {col.shortages.map((sh) => (
                                <span
                                  key={sh}
                                  className="rounded-md border border-[#f87171]/45 bg-[#f87171]/12 px-2 py-0.5 text-xs text-[#f87171]"
                                >
                                  {sh}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </>
    );
  };

  /** Offworld Colony telemetry card (Moon / Exoplanet). */
  const renderColonyCard = (colony: OffworldColony) => {
    const owner = state.civilizations.find((c) => c.id === colony.civId);
    const body = state.celestialBodies.find((b) => b.id === colony.bodyId);
    const tier = COLONY_TIER_META[colony.tier];
    const scanTarget = state.celestialBodies.find((b) => b.id === 'ares_exo');
    const hasObservatory = colony.buildings.includes('lunar_observatory');
    const needs = colony.needs ?? {
      water: colony.lifeSupport,
      food: colony.lifeSupport,
      lifeSupport: colony.lifeSupport,
      health: Math.round((colony.lifeSupport + colony.morale) / 2),
      morale: colony.morale,
    };
    const hydroActive =
      colony.hydroponicsActive ?? ((owner?.mastery.colony_craft ?? 0) >= 55 && getGood(colony.goods, 'water') > 0);
    const incomingMissions = state.missions.filter(
      (m) => m.status === 'en_route' && m.targetColonyId === colony.id && m.toBodyId === colony.bodyId,
    );
    const needColor = (val: number) =>
      val >= 65 ? 'bg-[#34d399]' : val >= 35 ? 'bg-[#f5b942]' : 'bg-[#f87171]';
    const stock = (
      [
        ['helium3', 'He-3'],
        ['lunar_titanium', 'Titan'],
        ['water_ice', 'Eis'],
        ['water', 'Wasser'],
        ['life_support', 'Leben'],
        ['medicine', 'Medizin'],
      ] as const
    ).map(([id, label]) => ({
      id,
      label,
      icon: GOOD_BY_ID.get(id)?.icon ?? '',
      amount: getGood(colony.goods, id),
    }));

    return (
      <section className="obs-card space-y-3 rounded-lg border-[#67d4f1]/45 p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#67d4f1]">
              {body?.icon ?? '🌕'} {body?.kind === 'moon' ? 'Mond-Kolonie' : `${body?.name ?? 'Außenwelt'}-Kolonie`}
            </div>
            <div className="font-display truncate text-sm font-semibold text-[#eef4fa]">
              {colony.name}
            </div>
            <div className="text-xs text-[#93a4b8]">
              {owner ? (
                <button
                  type="button"
                  onClick={() => onSelect({ kind: 'civ', id: owner.id })}
                  className="font-medium underline-offset-2 hover:underline cursor-pointer"
                  style={{ color: owner.color }}
                >
                  {owner.name}
                </button>
              ) : (
                <span>Unbekanntes Volk</span>
              )}{' '}
              · {tier.icon} {tier.label}
            </div>
          </div>
          <div className="shrink-0 text-right text-xs">
            <div className="font-display font-semibold tabular-nums text-[#eef4fa]">
              👥 {colony.population}
            </div>
            <div className="text-[#93a4b8]">seit J. {colony.foundedYear}</div>
          </div>
        </div>

        {hydroActive && (
          <div className="inline-flex items-center gap-1.5 rounded-md border border-[#34d399]/45 bg-[#34d399]/12 px-2.5 py-1 text-xs font-semibold text-[#34d399]">
            <span>🌱 Hydroponik aktiv</span>
          </div>
        )}

        <div className="space-y-2 rounded-lg border border-[#2a384a] bg-[#0b0f14]/60 p-2.5">
          <MeterBar label="💧 Wasser" value={needs.water} colorClass={needColor(needs.water)} />
          <MeterBar label="🍞 Nahrung" value={needs.food} colorClass={needColor(needs.food)} />
          <MeterBar label="🫁 Lebenserhaltung" value={needs.lifeSupport} colorClass={needColor(needs.lifeSupport)} />
          <MeterBar label="🩺 Medizin & Gesundheit" value={needs.health} colorClass={needColor(needs.health)} />
          <MeterBar label="😊 Moral" value={needs.morale} colorClass={needColor(needs.morale)} />
        </div>

        {incomingMissions.length > 0 && (
          <div className="space-y-1.5 rounded-lg border border-[#67d4f1]/40 bg-[#67d4f1]/8 p-2.5 text-xs">
            <div className="font-semibold text-[#67d4f1]">📦 Nachschub unterwegs ({incomingMissions.length})</div>
            {incomingMissions.map((m) => {
              const eta = Math.max(0, m.arrivalYear - getYearFraction(state));
              const cargoIcons = Object.entries(m.cargo)
                .filter(([, v]) => (v ?? 0) > 0)
                .map(([k, v]) => `${Math.round(v ?? 0)}× ${GOOD_BY_ID.get(k as never)?.icon ?? '📦'}`)
                .join(' ');
              return (
                <div key={m.id} className="flex items-center justify-between gap-2 text-[#eef4fa]">
                  <span className="truncate">
                    {MISSION_KIND_META[m.kind].icon} {m.name}
                  </span>
                  <span className="font-display shrink-0 tabular-nums text-[#93a4b8]">
                    {cargoIcons} · ~{(eta * 12).toFixed(1)} M.
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {scanTarget && (
          <MeterBar
            label={`🔭 Scan nach ${scanTarget.name}`}
            value={scanTarget.scanProgress}
            colorClass="bg-[#67d4f1]"
            valueText={
              scanTarget.discovered
                ? 'Entdeckt!'
                : hasObservatory
                  ? `${Math.round(scanTarget.scanProgress)}%`
                  : 'Observatorium fehlt'
            }
          />
        )}

        <div className="grid grid-cols-3 gap-1.5 text-center text-xs">
          {stock.map((g) => (
            <div
              key={g.id}
              className="rounded-md border border-[#2a384a] bg-[#0b0f14]/65 px-1 py-1.5"
            >
              <div className="text-sm leading-none">{g.icon}</div>
              <div className="font-display mt-0.5 font-semibold tabular-nums text-[#eef4fa]">
                {Math.round(g.amount)}
              </div>
              <div className="truncate text-[#93a4b8]">{g.label}</div>
            </div>
          ))}
        </div>

        <div className="font-display text-xs tabular-nums text-[#93a4b8]">
          Abgebaut: ⚡ {Math.floor(colony.he3Harvested)} He-3 · 🔩{' '}
          {Math.floor(colony.titaniumHarvested)} Titan · heimgeflogen{' '}
          {Math.floor(colony.he3ShippedHome)} He-3
        </div>

        <div className="flex flex-wrap gap-1.5">
          {colony.buildings.map((b) => (
            <span
              key={b}
              className="rounded-md border border-[#2a384a] bg-[#0b0f14]/65 px-2 py-0.5 text-xs text-[#eef4fa]"
            >
              {COLONY_BUILDING_META[b].icon} {COLONY_BUILDING_META[b].label}
            </span>
          ))}
        </div>

        {colony.shortages.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {colony.shortages.map((sh) => (
              <span
                key={sh}
                className="rounded-md border border-[#f87171]/45 bg-[#f87171]/15 px-2 py-0.5 text-xs text-[#f87171]"
              >
                {sh}
              </span>
            ))}
          </div>
        )}

        <ChronicleList title="Kolonie-Chronik" entries={colony.chronicle} />
      </section>
    );
  };

  const renderDepositDetails = (tile: Tile, meterColorClass: string) => {
    if (tile.resource === 'none') return null;
    const rarity = Math.max(0, tile.depositRarity ?? 0);
    const rarityMeta = getDepositRarityMeta(rarity);
    const maxCap = getDepositMaxCapacity(tile.resource, rarity);
    const cardDefId = getCardIdForResource(tile.resource);
    const cardDef = cardDefId ? FATE_CARD_BY_ID.get(cardDefId) ?? null : null;
    const nextMeta = rarity < MAX_DEPOSIT_RARITY ? getDepositRarityMeta(rarity + 1) : null;
    const cardsNeeded = nextMeta?.cardsRequired ?? 0;

    const matchingStacks = cardDefId
      ? hand
          .filter((h) => h.defId === cardDefId)
          .sort((a, b) => {
            const aReady = getCardCount(a) >= cardsNeeded ? 1 : 0;
            const bReady = getCardCount(b) >= cardsNeeded ? 1 : 0;
            if (aReady !== bReady) return bReady - aReady;
            const aMatch = tile.ownerCivId !== null && a.offeredByCivId === tile.ownerCivId ? 1 : 0;
            const bMatch = tile.ownerCivId !== null && b.offeredByCivId === tile.ownerCivId ? 1 : 0;
            if (aMatch !== bMatch) return bMatch - aMatch;
            return getCardCount(b) - getCardCount(a);
          })
      : [];
    const bestStack = matchingStacks[0] ?? null;
    const stackCount = bestStack ? getCardCount(bestStack) : 0;
    const upgradeCost = bestStack ? getEffectiveCardCost(bestStack) : cardDef?.cost ?? 0;
    const canUpgrade = Boolean(
      nextMeta && onUpgradeDeposit && bestStack && stackCount >= cardsNeeded && state.worldPoints >= upgradeCost,
    );
    const yieldLabel = Number.isInteger(rarityMeta.yieldMult)
      ? `${rarityMeta.yieldMult}`
      : rarityMeta.yieldMult.toFixed(1).replace('.', ',');

    return (
      <div className="space-y-2">
        <div
          className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border bg-[#121821] px-2.5 py-1.5 text-xs"
          style={{ borderColor: `${rarityMeta.colorHex}55` }}
        >
          <span className="flex items-center gap-1.5 font-semibold text-[#eef4fa]">
            <span>{rarityMeta.icon}</span>
            <span style={{ color: rarityMeta.colorHex }}>{rarityMeta.label}</span>
          </span>
          <span className="font-display tabular-nums text-[#93a4b8]">
            {yieldLabel}× Ertrag · Max {maxCap}
          </span>
        </div>
        <MeterBar
          label="Vorrat"
          value={tile.resourceAmount}
          max={maxCap}
          colorClass={meterColorClass}
          valueText={
            tile.resourceAmount <= 0 ? 'Erschöpft' : `${Math.round(tile.resourceAmount)} / ${maxCap}`
          }
        />
        {renderDepositStatusBadge(tile.resource, tile.resourceAmount, rarity)}
        {nextMeta && cardDef && (
          <div className="space-y-1.5 rounded-lg border border-[#2a384a] bg-[#121821]/80 p-2 text-xs">
            <div className="flex items-center justify-between gap-2 text-[#93a4b8]">
              <span>
                Nächste Stufe:{' '}
                <strong className="text-[#eef4fa]">
                  {nextMeta.icon} {nextMeta.label}
                </strong>
              </span>
              <span className="font-display tabular-nums text-[#67d4f1]">
                {nextMeta.yieldMult.toFixed(1).replace('.', ',')}× Ertrag
              </span>
            </div>
            {onUpgradeDeposit && bestStack && stackCount >= cardsNeeded ? (
              <button
                type="button"
                disabled={!canUpgrade}
                onClick={() => onUpgradeDeposit(tile.id, bestStack.uid, cardsNeeded)}
                className={`font-display flex w-full items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold tabular-nums transition ${
                  canUpgrade
                    ? 'border-[#67d4f1]/60 bg-[#67d4f1]/15 text-[#eef4fa] hover:bg-[#67d4f1]/25 cursor-pointer'
                    : 'border-[#2a384a] bg-[#1a2330]/60 text-[#93a4b8] cursor-not-allowed'
                }`}
              >
                <span>
                  ⬆️ Auf {nextMeta.icon} {nextMeta.label} aufwerten ({cardsNeeded}× Karte · {upgradeCost} ⚡)
                </span>
              </button>
            ) : (
              <div className="font-display tabular-nums text-[#93a4b8]">
                {stackCount} / {cardsNeeded} {cardDef.icon} {cardDef.label}
                {bestStack?.offeredByCivName ? ` von ${bestStack.offeredByCivName}` : ''} gesammelt
              </div>
            )}
            {bestStack && stackCount >= cardsNeeded && state.worldPoints < upgradeCost && (
              <div className="font-display tabular-nums text-[#f87171]">
                Zu wenig Weltpunkte ({Math.floor(state.worldPoints)} / {upgradeCost} ⚡)
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  /** Moon / exoplanet tile telemetry card. */
  const renderOffworldTile = (tile: Tile) => {
    const body = engine.getActiveBody();
    const colony = state.colonies.find((c) => c.bodyId === body.id && c.tileId === tile.id) ?? null;
    const xenoSite = state.xenoSites.find((x) => x.bodyId === body.id && x.tileId === tile.id) ?? null;
    const latDeg = Math.round((Math.asin(Math.max(-1, Math.min(1, tile.center.y))) * 180) / Math.PI);
    const lonDeg = Math.round((Math.atan2(tile.center.x, tile.center.z) * 180) / Math.PI);
    const latLabel = `${Math.abs(latDeg)}° ${latDeg >= 0 ? 'N' : 'S'}`;
    const lonLabel = `${Math.abs(lonDeg)}° ${lonDeg >= 0 ? 'O' : 'W'}`;

    return (
      <>
        <div className="shrink-0 border-b border-[#2a384a] px-3.5 py-3">
          <div className="flex items-start justify-between gap-1.5">
            <InlineEditableTitle
              value={tile.customName ?? BIOME_LABELS[tile.biome]}
              placeholder={BIOME_LABELS[tile.biome]}
              onCommit={(name) => onRename(selection, name)}
            />
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => onFlyTo(tile.center, 2.35)}
                className="rounded-lg border border-[#2a384a] bg-[#1a2330] p-1.5 text-[#67d4f1] transition hover:border-[#67d4f1]/60 hover:bg-[#67d4f1]/15 cursor-pointer"
                title="Kachel fokussieren"
              >
                <Navigation className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-[#93a4b8] transition hover:bg-[#1a2330] hover:text-[#eef4fa] cursor-pointer"
                title="Schließen (ESC)"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="rounded-full border border-[#67d4f1]/45 bg-[#67d4f1]/12 px-2.5 py-0.5 font-semibold text-[#67d4f1]">
              {body.icon} {body.name}
            </span>
            <span className="rounded-full border border-[#2a384a] bg-[#1a2330] px-2.5 py-0.5 font-medium text-[#eef4fa]">
              {BIOME_LABELS[tile.biome]}
            </span>
          </div>

          <div className="font-display mt-2 flex items-center gap-1.5 text-xs tabular-nums text-[#93a4b8]">
            <MapPin className="h-3.5 w-3.5 text-[#67d4f1]" />
            <span>
              {latLabel}, {lonLabel}
            </span>
          </div>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5">
          {colony && renderColonyCard(colony)}

          {xenoSite && (
            <section className="obs-card space-y-2 rounded-lg border-[#34d399]/35 p-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <span className="font-display font-semibold text-[#eef4fa]">🏛️ {xenoSite.name}</span>
                <span
                  className={`font-display shrink-0 rounded-full border px-2 py-0.5 font-semibold ${
                    xenoSite.excavatedByCivId !== null
                      ? 'border-[#34d399]/50 bg-[#34d399]/15 text-[#34d399]'
                      : 'border-[#2a384a] bg-[#1a2330] text-[#93a4b8]'
                  }`}
                >
                  {xenoSite.excavatedByCivId !== null
                    ? `${XENO_FRAGMENT_META[xenoSite.techFragment].icon} ${XENO_FRAGMENT_META[xenoSite.techFragment].label}`
                    : '❔ Fragment'}
                </span>
              </div>
              <p className="italic leading-snug text-[#93a4b8]">{xenoSite.lore}</p>
              <MeterBar
                label="⛏️ Ausgrabung"
                value={xenoSite.excavationProgress}
                colorClass="bg-[#34d399]"
                valueText={`${Math.round(xenoSite.excavationProgress)} %`}
              />
              <div className="font-display tabular-nums text-[#93a4b8]">
                Gefahr{' '}
                <span className={xenoSite.hazardLevel >= 0.65 ? 'text-[#f87171]' : 'text-[#f5b942]'}>
                  {Math.round(xenoSite.hazardLevel * 100)} %
                </span>{' '}
                · Unfälle unter 25 % Xeno-Technologie
              </div>
            </section>
          )}

          <section className="grid grid-cols-2 gap-2 text-xs">
            <div className="obs-card rounded-lg p-2.5">
              <div className="text-[#93a4b8]">Temperatur</div>
              <div className="font-display mt-0.5 text-base font-semibold tabular-nums text-[#eef4fa]">
                {Math.round(tile.temperature)} °C
              </div>
            </div>
            <div className="obs-card rounded-lg p-2.5">
              <div className="text-[#93a4b8]">Atmosphäre</div>
              <div className="font-display mt-0.5 text-base font-semibold text-[#eef4fa]">
                {body.hasAtmosphere ? 'Vorhanden' : 'Vakuum'}
              </div>
            </div>
          </section>

          <section className="obs-card space-y-2 rounded-lg p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#93a4b8]">Rohstoffvorkommen</span>
              <span className="font-semibold text-[#eef4fa]">{RESOURCE_LABELS[tile.resource]}</span>
            </div>
            {tile.resource !== 'none' && renderDepositDetails(tile, 'bg-[#67d4f1]')}
          </section>

          {!colony && (
            <section className="obs-card rounded-lg border-[#67d4f1]/35 p-3 text-xs leading-snug text-[#eef4fa]">
              {state.colonies.some((c) => c.bodyId === body.id)
                ? '🌕 Kolonien in der Nähe bauen Helium-3 & Mond-Titan auf ihrer Kachel und den direkten Nachbarn ab.'
                : '🚀 Ab Epoche 6 starten Völker mit Raumhafen autonom Expeditionen hierher.'}
            </section>
          )}
        </div>
      </>
    );
  };

  const renderTile = (tile: Tile | undefined) => {
    if (!tile) {
      return <div className="p-4 text-xs text-[#93a4b8]">Kachel nicht gefunden.</div>;
    }
    if (state.activeBodyId !== 'home') return renderOffworldTile(tile);

    const latDeg = Math.round((Math.asin(Math.max(-1, Math.min(1, tile.center.y))) * 180) / Math.PI);
    const lonDeg = Math.round((Math.atan2(tile.center.x, tile.center.z) * 180) / Math.PI);
    const latLabel = `${Math.abs(latDeg)}° ${latDeg >= 0 ? 'N' : 'S'}`;
    const lonLabel = `${Math.abs(lonDeg)}° ${lonDeg >= 0 ? 'O' : 'W'}`;
    const localSeason = engine.getSeasonForTile(tile);
    const seasonMeta = SEASON_LABELS[localSeason];
    const effectiveTemp = engine.getEffectiveTemp(tile);
    const ownerCiv =
      tile.ownerCivId !== null
        ? state.civilizations.find((c) => c.id === tile.ownerCivId)
        : undefined;
    const settlement =
      tile.settlementId !== null
        ? state.settlements.find((s) => s.id === tile.settlementId)
        : undefined;
    const pickup = state.pickups.find((p) => p.tileId === tile.id);
    const droppedArtifact = state.artifacts.find(
      (a) => a.holderKind === 'dropped' && a.tileId === tile.id,
    );
    const droppedArtifactMeta = droppedArtifact
      ? ARTIFACT_BY_ID.get(droppedArtifact.id) ?? null
      : null;
    const tileWonder = state.wonders.find((w) => w.tileId === tile.id) ?? null;
    const tileWonderMeta = tileWonder ? WONDER_BY_ID.get(tileWonder.id) ?? null : null;
    const tileWonderOwner = tileWonder
      ? state.civilizations.find((c) => c.id === tileWonder.civId) ?? null
      : null;
    const crashedShip =
      tile.landmark === 'crashed_ship'
        ? state.crashedShips.find((x) => x.tileId === tile.id) ?? null
        : null;
    const meteorSite =
      tile.landmark === 'meteor_crater'
        ? state.meteorSites.find((x) => x.tileId === tile.id) ?? null
        : null;
    const ruin =
      tile.landmark === 'ancient_ruin'
        ? state.ruins.find((x) => x.tileId === tile.id) ?? null
        : null;
    const civName = (civId: number | null) =>
      civId !== null ? state.civilizations.find((c) => c.id === civId)?.name ?? null : null;
    const shipInvestigator = crashedShip ? civName(crashedShip.investigatedByCivId) : null;
    const ruinExcavator = ruin ? civName(ruin.excavatedByCivId) : null;
    const isWildlifeDeposit = WILDLIFE_RESOURCES.has(tile.resource);

    return (
      <>
        {/* Fixed Header */}
        <div className="shrink-0 border-b border-[#2a384a] px-3.5 py-3">
          <div className="flex items-start justify-between gap-1.5">
            <InlineEditableTitle
              value={tile.customName ?? BIOME_LABELS[tile.biome]}
              placeholder={BIOME_LABELS[tile.biome]}
              onCommit={(name) => onRename(selection, name)}
            />
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => onFlyTo(tile.center, 2.35)}
                className="rounded-lg border border-[#2a384a] bg-[#1a2330] p-1.5 text-[#67d4f1] transition hover:border-[#67d4f1]/60 hover:bg-[#67d4f1]/15 cursor-pointer"
                title="Kachel fokussieren"
              >
                <Navigation className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-[#93a4b8] transition hover:bg-[#1a2330] hover:text-[#eef4fa] cursor-pointer"
                title="Schließen (ESC)"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="rounded-full border border-[#2a384a] bg-[#1a2330] px-2.5 py-0.5 font-medium text-[#eef4fa]">
              {BIOME_LABELS[tile.biome]}
            </span>
            {tile.landmark !== 'none' && (
              <span className="rounded-full border border-[#f5b942]/45 bg-[#f5b942]/12 px-2.5 py-0.5 font-semibold text-[#f5b942]">
                ✨ {LANDMARK_LABELS[tile.landmark]}
              </span>
            )}
          </div>

          <div className="font-display mt-2 flex items-center gap-1.5 text-xs tabular-nums text-[#93a4b8]">
            <MapPin className="h-3.5 w-3.5 text-[#67d4f1]" />
            <span>
              {latLabel}, {lonLabel} · {seasonMeta.icon} {seasonMeta.label}
            </span>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5">
          {/* Crashed Spaceship */}
          {crashedShip && (
            <section className="obs-card space-y-2 rounded-lg border-[#67d4f1]/50 p-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#67d4f1]">🛸 Abgestürztes Raumschiff</span>
                <span className="font-display tabular-nums text-[#93a4b8]">
                  Jahr {crashedShip.crashedYear}
                </span>
              </div>
              <div className="text-xs text-[#93a4b8]">
                Fracht:{' '}
                <span className="font-semibold text-[#eef4fa]">
                  {SHIP_PAYLOAD_LABELS[crashedShip.payload]}
                </span>
              </div>
              <MeterBar
                label={shipInvestigator ? `Erforschung durch ${shipInvestigator}` : 'Erforschung'}
                value={crashedShip.studyProgress}
                colorClass="bg-[#67d4f1]"
              />
              {crashedShip.resolved ? (
                <div className="rounded-md border border-[#34d399]/40 bg-[#34d399]/12 px-2.5 py-1.5 text-xs text-[#34d399]">
                  ✓ Entschlüsselt{crashedShip.techName ? `: ${crashedShip.techName}` : ''}
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-xs text-[#93a4b8]">
                  <Brain className="h-3.5 w-3.5 text-[#67d4f1]" />
                  <span>Benötigt ein Volk mit Int. ≥ 32 in der Nähe</span>
                </div>
              )}
            </section>
          )}

          {/* Meteor Crater */}
          {meteorSite && (
            <section className="obs-card space-y-2 rounded-lg border-[#f5b942]/50 p-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#f5b942]">☄️ Meteoritenkrater</span>
                <span className="font-display tabular-nums text-[#93a4b8]">
                  Jahr {meteorSite.impactYear}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#eef4fa]">{meteorSite.resourceName}</span>
                {tile.resourceAmount <= 0 && (
                  <span className="rounded-full border border-[#2a384a] bg-[#0b0f14]/70 px-2 py-0.5 text-xs font-semibold text-[#93a4b8]">
                    Erschöpft
                  </span>
                )}
              </div>
              <MeterBar
                label="Verbleibender Vorrat"
                value={tile.resourceAmount}
                max={Math.max(1, meteorSite.initialAmount)}
                colorClass="bg-[#f5b942]"
                valueText={`${Math.max(0, Math.round(tile.resourceAmount))} / ${Math.round(meteorSite.initialAmount)}`}
              />
              {meteorSite.researchedByCivIds.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#93a4b8]">
                  <span>Erforscht von:</span>
                  {meteorSite.researchedByCivIds.map((id) => (
                    <span
                      key={id}
                      className="rounded-full border border-[#34d399]/40 bg-[#34d399]/12 px-2 py-0.5 font-medium text-[#34d399]"
                    >
                      {civName(id) ?? `Volk ${id}`}
                    </span>
                  ))}
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-xs text-[#93a4b8]">
                  <Brain className="h-3.5 w-3.5 text-[#67d4f1]" />
                  <span>Noch unerforscht — benötigt Int. ≥ 30</span>
                </div>
              )}
            </section>
          )}

          {/* Ancient Ruin */}
          {ruin && (
            <section className="obs-card space-y-2 rounded-lg border-[#f5b942]/45 p-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#f5b942]">🏚️ Uralte Ruine</span>
                <span className="font-display tabular-nums text-[#93a4b8]">
                  Verlassen J. {ruin.abandonedYear}
                </span>
              </div>
              <div className="font-display text-sm font-semibold text-[#eef4fa]">
                {ruin.originalName}
              </div>
              <MeterBar
                label={ruinExcavator ? `Ausgrabung durch ${ruinExcavator}` : 'Ausgrabung'}
                value={ruin.excavationProgress}
                colorClass="bg-[#f5b942]"
              />
              {ruin.excavationProgress >= 100 ? (
                <p className="rounded-md border border-[#f5b942]/35 bg-[#f5b942]/10 px-2.5 py-1.5 text-xs leading-snug text-[#eef4fa]">
                  📜 {ruin.loreSummary}
                </p>
              ) : (
                <p className="text-xs italic text-[#93a4b8]">
                  Wartet auf Archäologen & Gelehrte…
                </p>
              )}
            </section>
          )}

          {/* World Wonder on this Tile */}
          {tileWonder && tileWonderMeta && (
            <section className="obs-card space-y-2.5 rounded-lg border-[#f5b942]/60 p-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-[#f5b942]">
                  <Crown className="h-3.5 w-3.5" />
                  <span>
                    {tileWonder.progress >= 100
                      ? 'Vollendetes Weltwunder'
                      : 'Weltwunder im Bau'}
                  </span>
                </span>
                <span className="font-display font-semibold tabular-nums text-[#f5b942]">
                  {tileWonder.progress >= 100
                    ? '100 % ✓'
                    : `${Math.round(tileWonder.progress)} %`}
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#f5b942]/50 bg-[#0b0f14]/80 text-2xl">
                  {tileWonderMeta.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-display truncate text-sm font-semibold text-[#eef4fa]">
                    {tileWonderMeta.label}
                  </div>
                  <p className="text-xs leading-snug text-[#93a4b8]">{tileWonderMeta.summary}</p>
                </div>
              </div>

              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#0b0f14]/90 ring-1 ring-[#2a384a]/70">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    tileWonder.progress >= 100 ? 'bg-[#f5b942]' : 'bg-[#67d4f1]'
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, tileWonder.progress))}%` }}
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                {tileWonderOwner ? (
                  <button
                    type="button"
                    onClick={() => onSelect({ kind: 'civ', id: tileWonderOwner.id })}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#2a384a] bg-[#0b0f14]/70 px-2.5 py-0.5 font-semibold text-[#eef4fa] transition hover:border-[#67d4f1]/60 hover:text-[#67d4f1] cursor-pointer"
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: tileWonderOwner.color }}
                    />
                    <span>{tileWonderOwner.name}</span>
                  </button>
                ) : (
                  <span className="text-[#93a4b8]">Erbauer unbekannt</span>
                )}
                <span className="font-display tabular-nums text-[#93a4b8]">
                  {tileWonder.completedYear !== null
                    ? `Vollendet J. ${tileWonder.completedYear}`
                    : `Seit J. ${tileWonder.startedYear}`}
                </span>
              </div>
            </section>
          )}

          {/* Core Geography Metrics */}
          <div className="grid grid-cols-2 gap-2">
            <div className="obs-card rounded-lg p-2.5">
              <div className="text-xs text-[#93a4b8]">Temperatur</div>
              <div className="font-display mt-0.5 text-base font-semibold tabular-nums text-[#eef4fa]">
                {effectiveTemp.toFixed(1)} °C
              </div>
              <div className="font-display text-xs tabular-nums text-[#93a4b8]">
                Basis: {tile.temperature.toFixed(0)} °C
              </div>
            </div>
            <div className="obs-card rounded-lg p-2.5">
              <div className="text-xs text-[#93a4b8]">Höhenlage</div>
              <div className="font-display mt-0.5 text-base font-semibold tabular-nums text-[#eef4fa]">
                {tile.elevation >= 0 ? '+' : ''}
                {Math.round(tile.elevation * 1000)} m
              </div>
              <div className="font-display text-xs tabular-nums text-[#93a4b8]">
                {tile.isWater ? 'Gewässer' : 'Festland'} · #{tile.id}
              </div>
            </div>
          </div>

          {/* Climate & Soil Bars */}
          <section className="obs-card space-y-2.5 rounded-lg p-3">
            <MeterBar
              label="Feuchtigkeit"
              value={tile.moisture * 100}
              colorClass="bg-[#67d4f1]"
            />
            <MeterBar
              label="Bodenfruchtbarkeit"
              value={tile.fertility * 100}
              colorClass="bg-[#34d399]"
            />
            <MeterBar
              label="Trampelpfad / Wegnutzung"
              value={tile.roadWear * 100}
              colorClass="bg-[#f5b942]"
            />
            {tile.pollution > 0.01 && (
              <MeterBar
                label="Umweltbelastung"
                value={tile.pollution * 100}
                colorClass="bg-[#f87171]"
              />
            )}
          </section>

          {/* Dropped Unique Legendary Artifact */}
          {droppedArtifact && droppedArtifactMeta && (
            <section className="obs-card space-y-2 rounded-lg border-[#f5b942]/60 p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#f5b942]">
                <Crown className="h-3.5 w-3.5" />
                <span>Legendäres Welt-Artefakt (Unikat)</span>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#f5b942]/50 bg-[#0b0f14]/80 text-xl">
                  {droppedArtifactMeta.icon}
                </span>
                <div className="min-w-0">
                  <div className="font-display truncate text-sm font-semibold text-[#eef4fa]">
                    {droppedArtifactMeta.label}
                  </div>
                  <p className="text-xs leading-snug text-[#93a4b8]">
                    {getOriginalPowerText(droppedArtifactMeta)}
                  </p>
                </div>
              </div>
              <p className="text-xs leading-snug text-[#f5b942]">
                Liegt unbewacht auf dieser Kachel — der erste vorbeikommende Bewohner nimmt es für
                sein Volk auf.
              </p>
            </section>
          )}

          {/* Undiscovered Placed Pickup */}
          {pickup && (
            <section className="obs-card space-y-1 rounded-lg border-[#f5b942]/45 p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#f5b942]">
                <span className="text-base">{PICKUP_META[pickup.itemId].icon}</span>
                <span>Unentdeckte Gabe: {PICKUP_META[pickup.itemId].label}</span>
              </div>
              <p className="text-xs leading-snug text-[#93a4b8]">
                Liegt seit Jahr {pickup.placedYear} auf dieser Kachel und wartet darauf, von einem
                neugierigen Bewohner entdeckt zu werden.
              </p>
            </section>
          )}

          {/* Resource / Wildlife Herd Card */}
          <section className="obs-card space-y-2 rounded-lg p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#93a4b8]">
                {isWildlifeDeposit ? 'Wildtierherde / Fauna' : 'Rohstoffvorkommen'}
              </span>
              <span className="font-semibold text-[#eef4fa]">
                {RESOURCE_LABELS[tile.resource]}
              </span>
            </div>
            {tile.resource !== 'none' && (
              <div className="space-y-2">
                {renderDepositDetails(tile, 'bg-[#34d399]')}
                {tile.resource === 'stone' && (
                  <p className="text-xs text-[#34d399]">
                    💎 Birgt tief drin Smaragde, Rubine & Diamanten.
                  </p>
                )}
                {ownerCiv && (
                  <div className="space-y-1">
                    <span
                      className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold text-[#eef4fa]"
                      style={{
                        borderColor: ownerCiv.color,
                        backgroundColor: `${ownerCiv.color}2b`,
                      }}
                    >
                      🚩 Beansprucht von {ownerCiv.name}
                    </span>
                    <p className="text-xs leading-snug text-[#93a4b8]">
                      Andere Völker müssen dieses Vorkommen im Krieg erobern oder handeln.
                    </p>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Owner & Settlement Navigation Links */}
          {(ownerCiv || settlement) && (
            <section className="space-y-2">
              {ownerCiv && (
                <button
                  type="button"
                  onClick={() => onSelect({ kind: 'civ', id: ownerCiv.id })}
                  className="obs-card flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs transition hover:border-[#67d4f1]/60 cursor-pointer"
                >
                  <span className="flex items-center gap-2 text-[#93a4b8]">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: ownerCiv.color }}
                    />
                    <span>Hoheitsgebiet:</span>
                    <strong className="font-semibold text-[#eef4fa]">{ownerCiv.name}</strong>
                  </span>
                  <Brain className="h-3.5 w-3.5 text-[#67d4f1]" />
                </button>
              )}

              {settlement && (
                <button
                  type="button"
                  onClick={() => onSelect({ kind: 'settlement', id: settlement.id })}
                  className="obs-card flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs transition hover:border-[#67d4f1]/60 cursor-pointer"
                >
                  <span className="flex items-center gap-2 text-[#93a4b8]">
                    <Home className="h-3.5 w-3.5 text-[#67d4f1]" />
                    <span>Siedlung:</span>
                    <strong className="font-semibold text-[#eef4fa]">{settlement.name}</strong>
                  </span>
                  <Navigation className="h-3.5 w-3.5 text-[#67d4f1]" />
                </button>
              )}
            </section>
          )}
        </div>
      </>
    );
  };

  return (
    <aside
      aria-label="Inspektor"
      className="fixed top-[3.85rem] right-3 max-h-[calc(100vh-5rem)] z-30 flex w-[22.5rem] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-xl obs-panel-strong obs-reticle text-[#eef4fa]"
    >
      {selection.kind === 'citizen' &&
        renderCitizen(state.citizens.find((c) => c.id === selection.id))}
      {selection.kind === 'settlement' &&
        renderSettlement(state.settlements.find((s) => s.id === selection.id))}
      {selection.kind === 'civ' &&
        renderCiv(state.civilizations.find((c) => c.id === selection.id))}
      {selection.kind === 'tile' && renderTile(engine.getActiveTiles()[selection.id])}
    </aside>
  );
}
