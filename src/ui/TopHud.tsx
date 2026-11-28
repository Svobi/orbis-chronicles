import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Download,
  Eye,
  FolderOpen,
  Globe,
  HelpCircle,
  Lock,
  Menu,
  Pause,
  Pencil,
  Save,
  Settings,
  SkipForward,
  Sparkles,
  Upload,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { PLANET_TYPES, SEASON_LABELS } from '../sim/data/catalog';
import { CelestialBody, CelestialBodyId, OverlayMode, PlanetType, Season } from '../sim/types';

export interface TopHudProps {
  planetName: string;
  planetType: PlanetType;
  worldPoints: number;
  pointsPerYear: number;
  year: number;
  seasonNorth: Season;
  population: number;
  civCount: number;
  heldCardCount: number;
  globalCo2: number;
  globalTempDelta: number;
  satelliteCount: number;
  activeDroughtYears: number;
  activeStormYears: number;
  activeGoldenAgeYears: number;
  activePlagueYears: number;
  speed: number;
  overlayMode: OverlayMode;
  musicPlaying: boolean;
  musicMuted: boolean;
  musicVolume: number;
  musicTrackLabel: string;
  onRenamePlanet: (newName: string) => void;
  onCycleCiv: () => void;
  onSetSpeed: (speed: number) => void;
  onSetOverlayMode: (mode: OverlayMode) => void;
  onToggleMusic: () => void;
  onSkipMotif: () => void;
  onSetMusicVolume: (vol: number) => void;
  onOpenSettings: () => void;
  onOpenHelp?: () => void;
  onOpenNewWorld: () => void;
  onSaveWorld: () => void;
  onLoadWorld: () => void;
  onExportWorld: () => void;
  onImportWorld: () => void;
  celestialBodies: CelestialBody[];
  activeBodyId: CelestialBodyId;
  onSelectBody: (bodyId: CelestialBodyId) => void;
  /** Phase 6B: 3D system map toggle ('system' highlights the button; ESC returns to 'surface') */
  viewMode?: 'surface' | 'system' | 'galaxy';
  onToggleSystemMap?: () => void;
  /** Phase 6C: 3D galaxy map toggle (shown from Epoch 7 or once a neighbor system is discovered) */
  galaxyAvailable?: boolean;
  onToggleGalaxyMap?: () => void;
  /** Citizens with health < 25 from starvation, dehydration or freezing */
  criticalSurvivalCount?: number;
  /** Jumps the camera to a critically deprived citizen/settlement */
  onFocusCriticalCitizen?: () => void;
}

const BODY_ROLE_LABELS: Partial<Record<CelestialBody['kind'], string>> = {
  home_planet: 'Startplanet',
  moon: 'Mond',
};

/** Himmelskörper-Wechsler: discovered worlds are clickable, undiscovered ones show unlock hints. */
function CelestialBodySwitcher({
  celestialBodies,
  activeBodyId,
  onSelectBody,
}: {
  celestialBodies: CelestialBody[];
  activeBodyId: CelestialBodyId;
  onSelectBody: (bodyId: CelestialBodyId) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const active = celestialBodies.find((b) => b.id === activeBodyId) ?? celestialBodies[0];
  if (!active) return null;
  const discovered = celestialBodies.filter((b) => b.discovered);
  const locked = celestialBodies.filter((b) => !b.discovered);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition cursor-pointer ${
          activeBodyId === 'home'
            ? 'border-[#2a384a] bg-[#1a2330]/80 text-[#eef4fa] hover:border-[#67d4f1]/60'
            : 'border-[#67d4f1]/60 bg-[#67d4f1]/15 text-[#67d4f1] hover:bg-[#67d4f1]/25'
        }`}
        title="Himmelskörper-Wechsler: Ansicht zwischen Startplanet, Mond & entdeckten Welten wechseln"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="leading-none">{active.icon}</span>
        <span className="hidden max-w-[6.5rem] truncate 2xl:inline">{active.name}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-[#93a4b8] transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="obs-panel-strong absolute left-0 top-full z-40 mt-2 w-72 rounded-xl p-2">
          <div className="px-2 pb-1.5 pt-0.5 text-xs font-semibold text-[#93a4b8]">
            Entdeckte Welten
          </div>
          <div className="space-y-1" role="listbox">
            {discovered.map((b) => {
              const isActive = b.id === activeBodyId;
              const role = BODY_ROLE_LABELS[b.kind];
              return (
                <button
                  key={b.id}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  onClick={() => {
                    setOpen(false);
                    if (!isActive) onSelectBody(b.id);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left text-xs transition cursor-pointer ${
                    isActive
                      ? 'border-[#67d4f1]/60 bg-[#67d4f1]/15 text-[#eef4fa]'
                      : 'border-transparent text-[#eef4fa] hover:border-[#2a384a] hover:bg-[#1a2330]'
                  }`}
                  title={b.description}
                >
                  <span className="text-base leading-none">{b.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{b.name}</span>
                    {role && <span className="block text-xs text-[#93a4b8]">{role}</span>}
                  </span>
                  {isActive && <span className="text-xs font-semibold text-[#67d4f1]">Aktiv</span>}
                </button>
              );
            })}
          </div>

          {locked.length > 0 && (
            <>
              <div className="mt-2 border-t border-[#2a384a] px-2 pb-1.5 pt-2 text-xs font-semibold text-[#93a4b8]">
                Unentdeckte Welten
              </div>
              <div className="space-y-1">
                {locked.map((b) => (
                  <div
                    key={b.id}
                    aria-disabled="true"
                    className="flex cursor-not-allowed items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs text-[#93a4b8] opacity-75"
                    title={`${b.name} ist noch unentdeckt. ${b.discoveryEpochHint} — sobald deine Zivilisation sie entdeckt, kannst du hierher wechseln.`}
                  >
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{b.name}</span>
                      <span className="block truncate text-xs">{b.discoveryEpochHint}</span>
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

const OVERLAY_OPTIONS: { id: OverlayMode; icon: string; label: string; title: string }[] = [
  { id: 'normal', icon: '🌍', label: 'Normal', title: 'Natürliche Planetenansicht' },
  { id: 'resources', icon: '⛏️', label: 'Rohstoffe & Tiere', title: 'Vorkommen & Tierherden hervorheben' },
  { id: 'climate', icon: '🌡️', label: 'Klima', title: 'Temperatur- & Klimazonen' },
  { id: 'fertility', icon: '🌱', label: 'Fruchtbarkeit', title: 'Bodenfruchtbarkeit' },
  { id: 'territory', icon: '🚩', label: 'Gebiete', title: 'Grenzen der Völker' },
  { id: 'happiness', icon: '😊', label: 'Stimmung', title: 'Zufriedenheit der Siedlungen' },
  { id: 'ecology', icon: '🌿', label: 'Öko', title: 'Ökologie, Wald & Umweltzustand' },
];

const SPEED_OPTIONS: { value: number; label: string; title: string }[] = [
  { value: 0, label: '0×', title: 'Pause (Leertaste)' },
  { value: 1, label: '1×', title: 'Normale Geschwindigkeit (Taste 1)' },
  { value: 2, label: '2×', title: 'Doppelte Geschwindigkeit (Taste 2)' },
  { value: 5, label: '5×', title: 'Schnellvorlauf (Taste 3)' },
];

export function TopHud({
  planetName,
  planetType,
  worldPoints,
  pointsPerYear,
  year,
  seasonNorth,
  population,
  civCount,
  heldCardCount,
  globalCo2,
  globalTempDelta,
  satelliteCount,
  activeDroughtYears,
  activeStormYears,
  activeGoldenAgeYears,
  activePlagueYears,
  speed,
  overlayMode,
  musicPlaying,
  musicMuted,
  musicVolume,
  musicTrackLabel,
  onRenamePlanet,
  onCycleCiv,
  onSetSpeed,
  onSetOverlayMode,
  onToggleMusic,
  onSkipMotif,
  onSetMusicVolume,
  onOpenSettings,
  onOpenHelp,
  onOpenNewWorld,
  onSaveWorld,
  onLoadWorld,
  onExportWorld,
  onImportWorld,
  celestialBodies,
  activeBodyId,
  onSelectBody,
  viewMode = 'surface',
  onToggleSystemMap,
  galaxyAvailable = false,
  onToggleGalaxyMap,
  criticalSurvivalCount = 0,
  onFocusCriticalCitizen,
}: TopHudProps) {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(planetName);
  const [musicOpen, setMusicOpen] = useState(false);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!editingName) {
      setDraftName(planetName);
    }
  }, [planetName, editingName]);

  useEffect(() => {
    if (editingName) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editingName]);

  // Close lens dropdown on outside click
  useEffect(() => {
    if (!overlayOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (overlayRef.current && !overlayRef.current.contains(e.target as Node)) {
        setOverlayOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [overlayOpen]);

  // Close main menu on outside click
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [menuOpen]);

  const planetMeta = PLANET_TYPES.find((p) => p.id === planetType) ?? PLANET_TYPES[0];
  const seasonMeta = SEASON_LABELS[seasonNorth];
  const activeOverlay = OVERLAY_OPTIONS.find((o) => o.id === overlayMode) ?? OVERLAY_OPTIONS[0];
  const isAudioActive = musicPlaying && !musicMuted;

  const tempText =
    Math.abs(globalTempDelta) < 0.05
      ? '+0.0°C'
      : `${globalTempDelta > 0 ? '+' : ''}${globalTempDelta.toFixed(1)}°C`;
  const climateStatus =
    globalTempDelta >= 2.5
      ? 'Kritische Klimakrise (Kipppunkt!)'
      : globalTempDelta >= 1.0
        ? 'Spürbare Erwärmung'
        : 'Stabiles Klima';
  const climatePillClass =
    globalTempDelta >= 2.5
      ? 'border-[#f87171]/65 bg-[#f87171]/15 text-[#f87171] animate-pulse'
      : globalTempDelta >= 1.0
        ? 'border-[#f5b942]/50 bg-[#f5b942]/12 text-[#f5b942]'
        : 'border-[#2a384a] bg-[#1a2330]/75 text-[#eef4fa]';

  const commitName = () => {
    const trimmed = draftName.trim();
    if (trimmed) {
      onRenamePlanet(trimmed);
    } else {
      setDraftName(planetName);
    }
    setEditingName(false);
  };

  const hasStatusPills =
    activeDroughtYears > 0 ||
    activeStormYears > 0 ||
    activeGoldenAgeYears > 0 ||
    activePlagueYears > 0 ||
    criticalSurvivalCount > 0;

  return (
    <header className="pointer-events-none fixed top-2.5 left-3 right-3 z-30 flex flex-wrap items-center justify-between gap-2 lg:flex-nowrap">
      {/* Left Observatory Island: Planet Identity, World Points, Calendar, Population & Climate */}
      <div className="obs-panel pointer-events-auto flex h-11 min-w-0 items-center gap-2 rounded-xl px-2.5 whitespace-nowrap">
        {/* Editable Planet Name + Celestial Switcher */}
        <div className="flex items-center gap-1.5">
          <span className="text-base leading-none" title={planetMeta.label}>
            {planetMeta.icon}
          </span>
          {editingName ? (
            <form
              className="flex items-center gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                commitName();
              }}
            >
              <input
                ref={inputRef}
                type="text"
                maxLength={32}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={commitName}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setDraftName(planetName);
                    setEditingName(false);
                  }
                }}
                className="font-display w-28 rounded-md border border-[#67d4f1]/70 bg-[#1a2330] px-1.5 py-0.5 text-sm font-semibold text-[#eef4fa] outline-none"
              />
              <button
                type="submit"
                className="rounded p-0.5 text-[#34d399] hover:bg-[#1a2330] cursor-pointer"
                title="Speichern"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setEditingName(true)}
              className="group flex items-center gap-1 rounded-md px-1 py-0.5 text-left transition hover:bg-[#1a2330] cursor-pointer"
              title="Klicken zum Umbenennen des Planeten"
            >
              <span className="font-display max-w-[7.5rem] truncate text-sm font-semibold tracking-tight text-[#eef4fa]">
                {planetName}
              </span>
              <Pencil className="h-3 w-3 text-[#93a4b8] opacity-0 transition group-hover:opacity-100" />
            </button>
          )}
          <CelestialBodySwitcher
            celestialBodies={celestialBodies}
            activeBodyId={activeBodyId}
            onSelectBody={onSelectBody}
          />
          {onToggleSystemMap && (
            <button
              type="button"
              onClick={onToggleSystemMap}
              aria-pressed={viewMode === 'system'}
              className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition cursor-pointer ${
                viewMode === 'system'
                  ? 'border-[#67d4f1]/60 bg-[#67d4f1]/15 text-[#67d4f1] hover:bg-[#67d4f1]/25'
                  : 'border-[#2a384a] bg-[#1a2330]/80 text-[#eef4fa] hover:border-[#67d4f1]/60'
              }`}
              title={
                viewMode === 'system'
                  ? 'Zurück zur Planetenansicht (ESC)'
                  : 'Systemkarte: Sonne, Umlaufbahnen & Raumschiffe in 3D — Welt anklicken zum Besuchen'
              }
            >
              <span className="leading-none">🪐</span>
              <span className="hidden 2xl:inline">Systemkarte</span>
            </button>
          )}
          {galaxyAvailable && onToggleGalaxyMap && (
            <button
              type="button"
              onClick={onToggleGalaxyMap}
              aria-pressed={viewMode === 'galaxy'}
              className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition cursor-pointer ${
                viewMode === 'galaxy'
                  ? 'border-[#67d4f1]/60 bg-[#67d4f1]/15 text-[#67d4f1] hover:bg-[#67d4f1]/25'
                  : 'border-[#2a384a] bg-[#1a2330]/80 text-[#eef4fa] hover:border-[#67d4f1]/60'
              }`}
              title={
                viewMode === 'galaxy'
                  ? 'Zurück zur Planetenansicht (ESC)'
                  : 'Galaxie: Nachbarsterne, Alien-Territorien & Sprungrouten in 3D — Stern anklicken zum Besuchen'
              }
            >
              <span className="leading-none">🌌</span>
              <span className="hidden 2xl:inline">Galaxie</span>
            </button>
          )}
        </div>

        <div className="h-4 w-px shrink-0 bg-[#2a384a]" />

        {/* World Points (Amber ⚡ + Emerald/Coral net income after decree upkeep) */}
        <div
          className="flex items-center gap-1.5"
          title={`Weltpunkte: ${Math.floor(worldPoints)} (${pointsPerYear >= 0 ? '+' : ''}${pointsPerYear.toFixed(1)} pro Jahr netto)`}
        >
          <div className="flex items-center gap-1 text-[#f5b942]">
            <Zap className="h-3.5 w-3.5 fill-[#f5b942]/30" />
            <span className="font-display text-sm font-bold tabular-nums">
              {Math.floor(worldPoints)}
            </span>
          </div>
          <span
            className={`font-display rounded-md border px-1.5 py-0.5 text-xs font-semibold tabular-nums ${
              pointsPerYear >= 0
                ? 'border-[#34d399]/35 bg-[#34d399]/12 text-[#34d399]'
                : 'border-[#f87171]/45 bg-[#f87171]/15 text-[#f87171]'
            }`}
          >
            {pointsPerYear >= 0 ? `+${pointsPerYear.toFixed(1)}/J` : `${pointsPerYear.toFixed(1)}/J`}
          </span>
        </div>

        <div className="h-4 w-px shrink-0 bg-[#2a384a]" />

        {/* Year & Season */}
        <div
          className="flex items-center gap-1.5 text-xs"
          title={`Jahr ${year} — Nordhalbkugel: ${seasonMeta.label}`}
        >
          <span className="font-display font-semibold tabular-nums text-[#eef4fa]">
            Jahr {year}
          </span>
          <span className="flex items-center gap-1 text-[#93a4b8]">
            <span>{seasonMeta.icon}</span>
            <span className="hidden 2xl:inline">{seasonMeta.label}</span>
          </span>
        </div>

        <div className="h-4 w-px shrink-0 bg-[#2a384a]" />

        {/* Population, Civs & Satellites */}
        <div className="flex items-center gap-1.5">
          <div
            className="flex items-center gap-1 text-xs text-[#eef4fa]"
            title="Gesamtbevölkerung auf dem Planeten"
          >
            <Users className="h-3.5 w-3.5 text-[#67d4f1]" />
            <span className="font-display font-semibold tabular-nums">{population}</span>
          </div>

          <button
            type="button"
            onClick={onCycleCiv}
            disabled={civCount === 0}
            className="flex items-center gap-1 rounded-lg border border-[#2a384a] bg-[#1a2330]/80 px-2 py-0.5 text-xs font-medium text-[#eef4fa] transition hover:border-[#67d4f1]/60 hover:text-white disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            title={
              heldCardCount > 0
                ? `${heldCardCount} Epochen-Karte(n) bei Völkern gehortet — klicken zum Ansehen`
                : 'Klicken, um durch die Völker zu schalten und sie zu inspizieren'
            }
          >
            <Sparkles className="h-3 w-3 text-[#67d4f1]" />
            <span className="font-display font-semibold tabular-nums">{civCount}</span>
            <span className="hidden xl:inline text-[#93a4b8]">
              {civCount === 1 ? 'Volk' : 'Völker'}
            </span>
            {heldCardCount > 0 && (
              <span className="font-display ml-0.5 rounded-md border border-[#67d4f1]/45 bg-[#67d4f1]/15 px-1 text-xs font-semibold tabular-nums text-[#67d4f1]">
                🃏 {heldCardCount}
              </span>
            )}
          </button>

          {satelliteCount > 0 && (
            <span
              className="font-display inline-flex items-center gap-1 rounded-lg border border-[#2a384a] bg-[#1a2330]/80 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-[#67d4f1]"
              title={`${satelliteCount} Orbital-${satelliteCount === 1 ? 'Satellit' : 'Satelliten'} im Umlauf`}
            >
              <span>🛰️</span>
              <span>{satelliteCount}</span>
            </span>
          )}
        </div>

        <div className="h-4 w-px shrink-0 bg-[#2a384a]" />

        {/* Global Climate / CO2 Pill */}
        <span
          className={`font-display inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-semibold tabular-nums transition ${climatePillClass}`}
          title={`Globales Klima: ${climateStatus} · ${Math.round(globalCo2)} ppm CO₂ (${tempText})`}
        >
          <span>🌡️</span>
          <span>{tempText}</span>
        </span>

        {/* Active Crisis / Golden Age Pills */}
        {hasStatusPills && (
          <>
            <div className="h-4 w-px shrink-0 bg-[#2a384a]" />
            <div className="flex items-center gap-1">
              {criticalSurvivalCount > 0 && (
                <button
                  type="button"
                  onClick={onFocusCriticalCitizen}
                  className="font-display inline-flex items-center gap-1 rounded-lg border border-[#f87171]/70 bg-[#f87171]/20 px-2 py-0.5 text-xs font-semibold tabular-nums text-[#f87171] transition hover:bg-[#f87171]/30 cursor-pointer"
                  title="Bewohner verhungern, verdursten oder erfrieren — klicken, um zur größten Not zu fliegen"
                >
                  <span>💀</span>
                  <span>{criticalSurvivalCount} in Not</span>
                </button>
              )}
              {activeDroughtYears > 0 && (
                <span
                  className="font-display inline-flex items-center gap-1 rounded-lg border border-[#f87171]/55 bg-[#f87171]/15 px-2 py-0.5 text-xs font-semibold tabular-nums text-[#f87171]"
                  title="Aktive weltweite Dürre — Ernten halbiert"
                >
                  <span>☀️</span>
                  <span>Dürre {activeDroughtYears}J</span>
                </span>
              )}
              {activeStormYears > 0 && (
                <span
                  className="font-display inline-flex items-center gap-1 rounded-lg border border-[#67d4f1]/55 bg-[#67d4f1]/15 px-2 py-0.5 text-xs font-semibold tabular-nums text-[#67d4f1]"
                  title="Aktive heftige Unwetter — Reisen & Moral erschwert"
                >
                  <span>⛈️</span>
                  <span>Sturm {activeStormYears}J</span>
                </span>
              )}
              {activeGoldenAgeYears > 0 && (
                <span
                  className="font-display inline-flex items-center gap-1 rounded-lg border border-[#f5b942]/60 bg-[#f5b942]/15 px-2 py-0.5 text-xs font-semibold tabular-nums text-[#f5b942]"
                  title="Kosmisches Goldenes Zeitalter — Forschung, Glück & Weltpunkte beflügelt"
                >
                  <span>🌌</span>
                  <span>Goldzeit {activeGoldenAgeYears}J</span>
                </span>
              )}
              {activePlagueYears > 0 && (
                <span
                  className="font-display inline-flex items-center gap-1 rounded-lg border border-[#f87171]/60 bg-[#f87171]/15 px-2 py-0.5 text-xs font-semibold tabular-nums text-[#f87171]"
                  title="Außerirdische Sporen-Seuche — Gesundheit der Bewohner bedroht"
                >
                  <span>🦠</span>
                  <span>Seuche {activePlagueYears}J</span>
                </span>
              )}
            </div>
          </>
        )}
      </div>

      {/* Right Observatory Island: Lens Dropdown, Speed, MIDI Music, Settings & New World */}
      <div className="obs-panel pointer-events-auto flex h-11 shrink-0 items-center gap-1.5 rounded-xl px-2 whitespace-nowrap">
        {/* Overlay Lens Dropdown */}
        <div ref={overlayRef} className="relative">
          <button
            type="button"
            onClick={() => setOverlayOpen((v) => !v)}
            className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-medium transition cursor-pointer ${
              overlayMode !== 'normal'
                ? 'border-[#67d4f1]/60 bg-[#67d4f1]/15 text-[#67d4f1]'
                : 'border-[#2a384a] bg-[#1a2330]/80 text-[#eef4fa] hover:border-[#67d4f1]/55'
            }`}
            title="Planeten-Ansicht / Daten-Linse umschalten"
            aria-expanded={overlayOpen}
            aria-haspopup="listbox"
          >
            <Eye className="h-3.5 w-3.5 text-[#67d4f1]" />
            <span>{activeOverlay.icon}</span>
            <span className="hidden sm:inline">{activeOverlay.label}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 text-[#93a4b8] transition-transform ${
                overlayOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {overlayOpen && (
            <div
              role="listbox"
              aria-label="Daten-Linsen"
              className="obs-panel-strong absolute right-0 top-full z-40 mt-2 w-60 rounded-xl p-1.5"
            >
              <div className="px-2.5 pb-1.5 pt-1 text-xs font-semibold text-[#93a4b8]">
                Daten-Linse
              </div>
              {OVERLAY_OPTIONS.map((opt) => {
                const active = overlayMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      onSetOverlayMode(opt.id);
                      setOverlayOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition cursor-pointer ${
                      active
                        ? 'border-[#67d4f1]/55 bg-[#67d4f1]/15 text-[#eef4fa]'
                        : 'border-transparent text-[#eef4fa] hover:bg-[#1a2330]'
                    }`}
                  >
                    <span className="text-base leading-none">{opt.icon}</span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold leading-tight">{opt.label}</div>
                      <div className="truncate text-xs text-[#93a4b8]">{opt.title}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="h-4 w-px shrink-0 bg-[#2a384a]" />

        {/* Speed Controls */}
        <div
          className="flex items-center gap-0.5 rounded-lg border border-[#2a384a] bg-[#0b0f14]/65 p-0.5"
          role="group"
          aria-label="Simulationsgeschwindigkeit"
        >
          {SPEED_OPTIONS.map((opt) => {
            const active = speed === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onSetSpeed(opt.value)}
                title={opt.title}
                className={`font-display flex items-center gap-0.5 rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums transition cursor-pointer ${
                  active
                    ? opt.value === 0
                      ? 'bg-[#f5b942]/20 text-[#f5b942] ring-1 ring-[#f5b942]/50'
                      : 'bg-[#34d399]/20 text-[#34d399] ring-1 ring-[#34d399]/50'
                    : 'text-[#93a4b8] hover:bg-[#1a2330] hover:text-[#eef4fa]'
                }`}
              >
                {opt.value === 0 ? <Pause className="h-3 w-3" /> : null}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        <div className="h-4 w-px shrink-0 bg-[#2a384a]" />

        {/* MIDI Music Widget */}
        <div
          className="relative flex items-center gap-0.5"
          onMouseEnter={() => setMusicOpen(true)}
          onMouseLeave={() => setMusicOpen(false)}
        >
          <button
            type="button"
            onClick={onToggleMusic}
            title={
              isAudioActive
                ? `Musik stummschalten · ${musicTrackLabel}`
                : `MIDI-Soundtrack starten · ${musicTrackLabel}`
            }
            className={`flex items-center rounded-lg border px-2 py-1 text-xs font-medium transition cursor-pointer ${
              isAudioActive
                ? 'border-[#67d4f1]/50 bg-[#67d4f1]/15 text-[#67d4f1] hover:bg-[#67d4f1]/25'
                : 'border-[#2a384a] bg-[#1a2330]/80 text-[#93a4b8] hover:border-[#67d4f1]/45 hover:text-[#eef4fa]'
            }`}
          >
            {isAudioActive ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onSkipMotif}
            title={`Nächstes MIDI-Motiv · Aktuell: ${musicTrackLabel}`}
            className="rounded-lg p-1 text-[#93a4b8] transition hover:bg-[#1a2330] hover:text-[#eef4fa] cursor-pointer"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>

          {/* Compact volume + track title popover on hover */}
          {musicOpen && (
            <div className="absolute right-0 top-full z-40 pt-2">
              <div className="obs-panel-strong w-60 rounded-xl p-3 whitespace-normal">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#93a4b8]">MIDI-Soundtrack</span>
                  <span className="font-display text-xs font-semibold tabular-nums text-[#67d4f1]">
                    {Math.round(musicVolume * 100)}%
                  </span>
                </div>
                <p
                  className="mb-2.5 truncate text-xs font-medium text-[#eef4fa]"
                  title={musicTrackLabel}
                >
                  🎵 {musicTrackLabel || 'Sphärenklang'}
                </p>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={musicVolume}
                  onChange={(e) => onSetMusicVolume(Number(e.target.value))}
                  aria-label="Musik-Lautstärke"
                  className="h-1.5 w-full cursor-pointer accent-[#67d4f1]"
                />
                {!musicPlaying && (
                  <p className="mt-2 text-xs text-[#93a4b8]">
                    Klicke auf das Lautsprecher-Symbol zum Starten.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Main menu: save, new world, settings & help */}
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
              menuOpen
                ? 'border-[#67d4f1]/60 bg-[#67d4f1]/15 text-[#67d4f1]'
                : 'border-[#2a384a] bg-[#1a2330]/90 text-[#eef4fa] hover:border-[#67d4f1]/60 hover:bg-[#67d4f1]/15'
            }`}
            title="Menü: Speichern, Laden, Export/Import, Neue Welt, Einstellungen & Hilfe"
            aria-label="Menü"
            aria-expanded={menuOpen}
          >
            <Menu className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Menü</span>
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-full z-40 pt-2">
              <div className="obs-panel-strong flex w-52 flex-col gap-0.5 rounded-xl p-1.5 text-xs whitespace-normal">
                {(
                  [
                    { icon: Save, label: 'Speichern', onClick: onSaveWorld },
                    { icon: FolderOpen, label: 'Laden', onClick: onLoadWorld },
                    { icon: Download, label: 'Exportieren (.orbis.json)', onClick: onExportWorld },
                    { icon: Upload, label: 'Importieren (.orbis.json)', onClick: onImportWorld },
                    { icon: Globe, label: 'Neue Welt', onClick: onOpenNewWorld },
                    { icon: Settings, label: 'Einstellungen', onClick: onOpenSettings },
                    ...(onOpenHelp ? [{ icon: HelpCircle, label: 'Hilfe', onClick: onOpenHelp }] : []),
                  ] as const
                ).map(({ icon: Icon, label, onClick }) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onClick();
                    }}
                    className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-[#eef4fa] transition hover:bg-[#67d4f1]/15 hover:text-[#67d4f1] cursor-pointer"
                  >
                    <Icon className="h-3.5 w-3.5 text-[#67d4f1]" />
                    {label}
                  </button>
                ))}
                <p className="px-2.5 pt-1 pb-0.5 text-[11px] leading-snug text-[#93a4b8]">
                  Automatische Sicherung zu Beginn jedes Jahres
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
