import { useState } from 'react';
import { Flame, MousePointer2, X, Zap } from 'lucide-react';
import {
  FATE_CARD_BY_ID,
  FIRST_CIV_CARD,
  HandCard,
  RECYCLE_CARD_POINTS,
  USAGE_MODE_META,
  getCardCount,
  getCardStyle,
  getEffectiveCardCost,
} from '../sim/cards';

export type ActionDrawerId = 'decrees' | 'creation' | 'artifacts' | 'museum' | 'civs' | 'space' | 'xeno' | null;

export interface ActiveDecreeChip {
  key: string;
  icon: string;
  label: string;
  scopeLabel: string;
  upkeep: number;
}

export interface ActionToolbarProps {
  hand: HandCard[];
  maxHandSize: number;
  selectedHandUid: string | null;
  activeDrawer?: ActionDrawerId;
  worldPoints: number;
  /** Total cards currently hoarded by civilizations (waiting for devotion to be sacrificed) */
  heldCardCount: number;
  activeDecreeCount: number;
  maxDecreeSlots: number;
  /** Live active decrees shown directly as compact aura chips in the bottom taskbar */
  activeDecreeChips?: ActiveDecreeChip[];
  artifactCount: number;
  /** Number of newly discovered artifacts sitting ready in the Artefakt-Tresor */
  artifactVaultCount?: number;
  museumCount: number;
  /** Phase 6A: show the 🚀 Raumfahrt button (Epoch 5+, spaceport, mission or colony exists) */
  spaceProgramVisible: boolean;
  activeMissionCount: number;
  /** Phase 6C: show the 👽 Xeno button (Epoch 7+, any alien contacted or any xeno site excavated) */
  xenoVisible?: boolean;
  contactedAlienCount?: number;
  onOpenXeno?: () => void;
  onSelectCard: (handUid: string | null) => void;
  onTriggerInstantCard: (handUid: string) => void;
  onRecycleCard: (handUid: string) => void;
  onOpenCreation: () => void;
  onOpenDecrees: () => void;
  onOpenArtifacts: () => void;
  onOpenMuseum: () => void;
  onOpenCivOverview: () => void;
  onOpenSpace: () => void;
  /** Flies the camera to the requesting settlement (or donor civ's capital) while keeping the card selected */
  onFlyToCiv?: (civId: number, settlementId?: number) => void;
}

export function ActionToolbar({
  hand,
  maxHandSize,
  selectedHandUid,
  activeDrawer = null,
  worldPoints,
  heldCardCount,
  activeDecreeCount,
  maxDecreeSlots,
  activeDecreeChips = [],
  artifactCount,
  artifactVaultCount = 0,
  museumCount,
  spaceProgramVisible,
  activeMissionCount,
  xenoVisible = false,
  contactedAlienCount = 0,
  onOpenXeno,
  onSelectCard,
  onTriggerInstantCard,
  onRecycleCard,
  onOpenCreation,
  onOpenDecrees,
  onOpenArtifacts,
  onOpenMuseum,
  onOpenCivOverview,
  onOpenSpace,
  onFlyToCiv,
}: ActionToolbarProps) {
  const [hoveredHandUid, setHoveredHandUid] = useState<string | null>(null);

  const previewUid = hoveredHandUid ?? selectedHandUid;
  const previewCard = previewUid ? hand.find((h) => h.uid === previewUid) ?? null : null;
  const previewDef = previewCard ? FATE_CARD_BY_ID.get(previewCard.defId) ?? null : null;
  const previewCost = previewCard ? getEffectiveCardCost(previewCard) : 0;
  const previewCount = previewCard ? getCardCount(previewCard) : 1;
  const isPreviewBlessed = Boolean(previewCard?.blessed && previewDef && previewDef.cost > 0);
  const isPreviewSelected = previewUid !== null && previewUid === selectedHandUid;
  const previewStyle = previewDef ? getCardStyle(previewDef) : null;

  const inspectorActive = selectedHandUid === null && activeDrawer === null;

  const toolButtonClass = (active: boolean) =>
    `flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition cursor-pointer whitespace-nowrap ${
      active
        ? 'border-[#67d4f1]/60 bg-[#67d4f1]/15 text-[#67d4f1]'
        : 'border-transparent text-[#eef4fa] hover:border-[#2a384a] hover:bg-[#1a2330]'
    }`;

  const countPillClass = (active: boolean) =>
    `font-display text-xs font-semibold tabular-nums ${
      active ? 'text-[#67d4f1]' : 'text-[#93a4b8]'
    }`;

  return (
    <div className="pointer-events-none fixed bottom-3 left-1/2 z-30 flex max-w-[calc(100vw-24px)] -translate-x-1/2 flex-col items-center">
      {/* Compact Card Preview Popover on Hover or Selection */}
      {previewCard && previewDef && previewStyle && (
        <div
          className="pointer-events-auto pb-2"
          onMouseEnter={() => setHoveredHandUid(previewCard.uid)}
          onMouseLeave={() =>
            setHoveredHandUid((curr) => (curr === previewCard.uid ? null : curr))
          }
        >
          <div
            className={`obs-panel-strong obs-reticle w-[20rem] max-w-[90vw] rounded-xl p-3.5 transition-all ${
              isPreviewBlessed
                ? 'border-[#f5b942]/75'
                : previewDef.usageMode === 'instant'
                  ? 'border-[#f87171]/60'
                  : 'border-[#67d4f1]/50'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`rounded-md px-2 py-0.5 text-xs font-semibold ${previewStyle.badgeClass}`}
                  title={previewStyle.label}
                >
                  {previewStyle.badge}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium ${
                    previewDef.usageMode === 'instant'
                      ? 'border-[#f87171]/45 bg-[#f87171]/15 text-[#f87171]'
                      : 'border-[#67d4f1]/40 bg-[#67d4f1]/12 text-[#67d4f1]'
                  }`}
                >
                  <span>{USAGE_MODE_META[previewDef.usageMode].icon}</span>
                  <span>{USAGE_MODE_META[previewDef.usageMode].shortLabel}</span>
                </span>
                {isPreviewBlessed && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[#f5b942]/60 bg-[#f5b942]/15 px-2 py-0.5 text-xs font-semibold text-[#f5b942]">
                    ✨ Geweiht −50 %
                  </span>
                )}
                {previewCount > 1 && (
                  <span className="font-display inline-flex items-center rounded-md border border-[#67d4f1]/55 bg-[#67d4f1]/18 px-2 py-0.5 text-xs font-bold tabular-nums text-[#67d4f1]">
                    ×{previewCount} im Stapel
                  </span>
                )}
              </div>

              {isPreviewSelected && (
                <button
                  type="button"
                  onClick={() => onSelectCard(null)}
                  className="rounded-lg p-1 text-[#93a4b8] transition hover:bg-[#1a2330] hover:text-[#eef4fa] cursor-pointer"
                  title="Karte weglegen (ESC)"
                  aria-label="Karte weglegen"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="mt-2.5 flex items-center gap-2.5">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border text-xl ${
                  isPreviewBlessed
                    ? 'border-[#f5b942]/60 bg-[#f5b942]/15'
                    : 'border-[#2a384a] bg-[#1a2330]'
                }`}
              >
                {previewDef.icon}
              </div>
              <div className="min-w-0">
                <div className="font-display truncate text-sm font-bold leading-tight text-[#eef4fa]">
                  {previewDef.label}
                </div>
                <div
                  className={`font-display mt-0.5 inline-flex items-center gap-1 text-xs font-semibold tabular-nums ${
                    worldPoints >= previewCost ? 'text-[#f5b942]' : 'text-[#f87171]'
                  }`}
                >
                  <Zap className="h-3.5 w-3.5" />
                  {isPreviewBlessed ? (
                    <>
                      <span className="font-normal text-[#93a4b8] line-through">
                        {previewDef.cost}
                      </span>
                      <span>{previewCost} Weltpunkte</span>
                    </>
                  ) : (
                    <span>{previewCost} Weltpunkte</span>
                  )}
                  {worldPoints < previewCost && (
                    <span className="font-normal text-[#f87171]">(zu wenig ⚡)</span>
                  )}
                </div>
              </div>
            </div>

            <p className="mt-2.5 text-xs leading-relaxed text-[#eef4fa]/90">
              {previewDef.detailDesc}
            </p>

            {/* Bittopfer: which civ sacrificed this card & what it prays for */}
            {previewCard.offeredByCivName && (
              <div className="mt-2.5 rounded-lg border border-[#2a384a] bg-[#121821] p-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5 font-semibold text-[#eef4fa]">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: previewCard.offeredByCivColor ?? '#67d4f1' }}
                    />
                    <span className="truncate">
                      Geopfert von {previewCard.offeredByCivName}
                      {previewCard.offeredBySettlementName ? ` · Stadt ${previewCard.offeredBySettlementName}` : ''}
                    </span>
                  </span>
                  {onFlyToCiv && previewCard.offeredByCivId !== undefined && (
                    <button
                      type="button"
                      onClick={() => onFlyToCiv(previewCard.offeredByCivId!, previewCard.offeredBySettlementId)}
                      title={
                        previewCard.offeredBySettlementName
                          ? `Kamera nach ${previewCard.offeredBySettlementName} fliegen — die Karte bleibt ausgewählt`
                          : 'Kamera zum Volk fliegen — die Karte bleibt ausgewählt'
                      }
                      className="shrink-0 rounded-md border border-[#67d4f1]/45 bg-[#67d4f1]/12 px-2 py-0.5 font-medium text-[#67d4f1] transition hover:bg-[#67d4f1]/22 cursor-pointer"
                    >
                      🧭 {previewCard.offeredBySettlementName ? `Nach ${previewCard.offeredBySettlementName}` : 'Zum Volk'}
                    </button>
                  )}
                </div>
                {previewCard.offeredReason && (
                  <div className="mt-1.5 font-medium text-[#f5b942]">{previewCard.offeredReason}</div>
                )}
                {previewDef.usageMode === 'place_on_globe' ? (
                  <div className="mt-1.5 text-[#93a4b8]">
                    Spiel innerhalb des markierten 3-Ring-Gebiets → <span className="text-[#34d399]">🙏 Gebet erhört!</span>
                  </div>
                ) : (
                  <div className="mt-1.5 text-[#93a4b8]">
                    Sofort auslösen → <span className="text-[#34d399]">🙏 Gebet erhört!</span>
                  </div>
                )}
              </div>
            )}

            {/* Instant Card CTA vs. Placement Hint */}
            {previewDef.usageMode === 'instant' ? (
              <div className="mt-2.5 flex flex-col gap-1.5 border-t border-[#2a384a] pt-2.5">
                <button
                  type="button"
                  disabled={worldPoints < previewCost}
                  onClick={() => {
                    setHoveredHandUid(null);
                    onTriggerInstantCard(previewCard.uid);
                  }}
                  className={`flex w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    worldPoints >= previewCost
                      ? 'border-[#f87171]/65 bg-[#f87171]/20 text-[#eef4fa] hover:bg-[#f87171]/30 cursor-pointer'
                      : 'border-[#2a384a] bg-[#1a2330]/60 text-[#93a4b8] cursor-not-allowed'
                  }`}
                >
                  <span>⚡ Jetzt sofort auslösen</span>
                </button>
                <span className="text-center text-xs text-[#93a4b8]">
                  {isPreviewSelected
                    ? 'Oder klicke erneut auf die Karte unten.'
                    : 'Wirkt sofort global ohne Zielkachel.'}
                </span>
              </div>
            ) : (
              <div className="mt-2.5 border-t border-[#2a384a] pt-2 text-xs">
                {isPreviewSelected ? (
                  <span className="font-medium text-[#67d4f1]">
                    Aktiv: Zielkachel auf dem Planeten wählen (ESC = Abbruch)
                  </span>
                ) : (
                  <span className="text-[#93a4b8]">
                    Karte anklicken, um sie auf der Kugel zu platzieren.
                  </span>
                )}
              </div>
            )}

            {previewDef.id !== FIRST_CIV_CARD.id && (
              <button
                type="button"
                onClick={() => {
                  setHoveredHandUid(null);
                  onRecycleCard(previewCard.uid);
                }}
                title="Karte auflösen (oder Shift + Klick auf die Karte): gibt einen Handplatz frei und schenkt dir Weltpunkte"
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#f5b942]/40 bg-[#f5b942]/10 px-3 py-1.5 text-xs font-semibold text-[#f5b942] transition hover:border-[#f5b942]/70 hover:bg-[#f5b942]/20 cursor-pointer"
              >
                <Flame className="h-3.5 w-3.5" />
                <span>In +{RECYCLE_CARD_POINTS} ⚡ auflösen (Shift+Klick)</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 2-Tier Observatory Dock */}
      <nav
        aria-label="Zentrale Spieler-Kartenleiste"
        className="obs-panel pointer-events-auto flex max-w-full flex-col rounded-xl"
      >
        {/* Tier 1: Compact Single-Line Tool Header Strip */}
        <div className="flex items-center justify-between gap-2 overflow-x-auto px-2 py-1.5">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onSelectCard(null)}
              title="Inspektor-Modus — Planetenkacheln, Städte & Bewohner untersuchen (ESC)"
              className={toolButtonClass(inspectorActive)}
            >
              <MousePointer2 className="h-3.5 w-3.5 shrink-0" />
              <span>Inspektor</span>
            </button>

            <button
              type="button"
              onClick={onOpenCreation}
              aria-pressed={activeDrawer === 'creation'}
              title="Schöpfung: Völker, Terraforming, Wahrzeichen & Prüfungen (Weltgeist-Shop)"
              className={toolButtonClass(activeDrawer === 'creation')}
            >
              <span>✨</span>
              <span>Schöpfung</span>
            </button>

            <button
              type="button"
              onClick={onOpenDecrees}
              aria-pressed={activeDrawer === 'decrees'}
              title={`Weltgeist-Fügungen verwalten (${activeDecreeCount}/${maxDecreeSlots} aktiv)`}
              className={toolButtonClass(activeDrawer === 'decrees')}
            >
              <span>📜</span>
              <span>Fügungen</span>
              <span className={countPillClass(activeDrawer === 'decrees')}>
                ({activeDecreeCount}/{maxDecreeSlots})
              </span>
            </button>

            {activeDecreeChips.length > 0 && (
              <div
                className="flex items-center gap-1 pl-0.5"
                aria-label="Aktive Fügungen"
              >
                {activeDecreeChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={onOpenDecrees}
                    title={`${chip.label} (${chip.scopeLabel}) · −${chip.upkeep.toFixed(1)} ⚡/J — Klicken zum Verwalten`}
                    className="inline-flex items-center gap-1 rounded-md border border-[#34d399]/50 bg-[#34d399]/14 px-1.5 py-0.5 text-xs font-medium text-[#eef4fa] transition hover:border-[#34d399] hover:bg-[#34d399]/24 cursor-pointer whitespace-nowrap"
                  >
                    <span>{chip.icon}</span>
                    <span className="hidden xl:inline max-w-[6.5rem] truncate text-[#34d399]">
                      {chip.scopeLabel}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={onOpenArtifacts}
              aria-pressed={activeDrawer === 'artifacts'}
              title={`Epochen-Artefakte & Tresor (${artifactCount} aktiv auf dem Planeten${artifactVaultCount > 0 ? `, ${artifactVaultCount} neu im Tresor` : ''})`}
              className={toolButtonClass(activeDrawer === 'artifacts')}
            >
              <span>✨</span>
              <span>Artefakte</span>
              <span className={countPillClass(activeDrawer === 'artifacts')}>
                ({artifactCount})
              </span>
              {artifactVaultCount > 0 && (
                <span className="font-display rounded-md border border-[#f5b942]/60 bg-[#f5b942]/18 px-1.5 py-0.5 text-xs font-semibold leading-none tabular-nums text-[#f5b942]">
                  +{artifactVaultCount} neu
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenCivOverview}
              aria-pressed={activeDrawer === 'civs'}
              title="Völkerübersicht: alle Völker im direkten Vergleich"
              className={toolButtonClass(activeDrawer === 'civs')}
            >
              <span>👥</span>
              <span>Völker</span>
            </button>

            <button
              type="button"
              onClick={onOpenMuseum}
              aria-pressed={activeDrawer === 'museum'}
              title={`Planeten-Museum: Zeitreise, Chronik, Wunder & Kosmos (${museumCount} Zeitkapseln)`}
              className={toolButtonClass(activeDrawer === 'museum')}
            >
              <span>🏛️</span>
              <span>Museum</span>
              <span className={countPillClass(activeDrawer === 'museum')}>({museumCount})</span>
            </button>

            {spaceProgramVisible && (
              <button
                type="button"
                onClick={onOpenSpace}
                aria-pressed={activeDrawer === 'space'}
                title={`Raumfahrt: Raketen-Missionen & Mond-Kolonien (${activeMissionCount} im Flug)`}
                className={toolButtonClass(activeDrawer === 'space')}
              >
                <span>🚀</span>
                <span>Raumfahrt</span>
                <span className={countPillClass(activeDrawer === 'space')}>
                  ({activeMissionCount})
                </span>
              </button>
            )}

            {xenoVisible && onOpenXeno && (
              <button
                type="button"
                onClick={onOpenXeno}
                aria-pressed={activeDrawer === 'xeno'}
                title={`Xeno-Diplomatie: Alien-Mächte, Erstkontakt & Gesten (${contactedAlienCount} kontaktiert)`}
                className={toolButtonClass(activeDrawer === 'xeno')}
              >
                <span>👽</span>
                <span>Xeno</span>
                <span className={countPillClass(activeDrawer === 'xeno')}>({contactedAlienCount})</span>
              </button>
            )}
          </div>

          {/* Right-aligned hand capacity readout */}
          <div className="ml-2 flex shrink-0 items-center gap-1 border-l border-[#2a384a] pl-2.5 text-xs whitespace-nowrap">
            <span className="font-display font-semibold tabular-nums text-[#eef4fa]">
              {hand.length}/{maxHandSize}
            </span>
            <span className="text-[#93a4b8]">Karten</span>
            {heldCardCount > 0 && (
              <span
                className="text-[#93a4b8]"
                title={`${heldCardCount} Epochen-Karte(n) werden von Völkern gehortet`}
              >
                · <span className="font-display tabular-nums text-[#67d4f1]">{heldCardCount}</span>{' '}
                gehortet
              </span>
            )}
          </div>
        </div>

        {/* 1px Hairline Divider */}
        <div className="h-px w-full bg-[#2a384a]" />

        {/* Tier 2: Tactile Fate Card Hand */}
        <div className="flex items-end gap-2 overflow-x-auto px-2.5 pb-2 pt-2.5">
          {hand.length === 0 && (
            <div className="px-3 py-2 text-xs text-[#93a4b8]">
              Keine Karten auf der Hand — deine Völker entdecken durch Arbeit & Forschung neue
              Epochen-Karten und opfern sie dir bei hoher Zuneigung.
            </div>
          )}
          {hand.map((item) => {
            const def = FATE_CARD_BY_ID.get(item.defId);
            if (!def) return null;
            const style = getCardStyle(def);
            const usage = USAGE_MODE_META[def.usageMode];
            const isSelected = selectedHandUid === item.uid;
            const effectiveCost = getEffectiveCardCost(item);
            const stackCount = getCardCount(item);
            const isBlessed = Boolean(item.blessed && def.cost > 0);
            const canAfford = worldPoints >= effectiveCost;

            return (
              <button
                key={item.uid}
                type="button"
                onMouseEnter={() => setHoveredHandUid(item.uid)}
                onMouseLeave={() =>
                  setHoveredHandUid((curr) => (curr === item.uid ? null : curr))
                }
                onClick={(e) => {
                  if (e.shiftKey && def.id !== FIRST_CIV_CARD.id) {
                    setHoveredHandUid(null);
                    onRecycleCard(item.uid);
                    return;
                  }
                  if (isSelected && def.usageMode === 'instant') {
                    setHoveredHandUid(null);
                    onTriggerInstantCard(item.uid);
                  } else {
                    const nextUid = isSelected ? null : item.uid;
                    onSelectCard(nextUid);
                    if (nextUid !== null && item.offeredByCivId !== undefined && onFlyToCiv) {
                      onFlyToCiv(item.offeredByCivId, item.offeredBySettlementId);
                    }
                  }
                }}
                title={
                  def.id === FIRST_CIV_CARD.id
                    ? `${def.label} — zum Platzieren anklicken`
                    : `${def.label}${stackCount > 1 ? ` (×${stackCount})` : ''}${item.offeredByCivName ? ` (von ${item.offeredByCivName}${item.offeredBySettlementName ? ` · ${item.offeredBySettlementName}` : ''} — Klick fliegt zur Stadt)` : ''} · Shift+Klick = 1× in +${RECYCLE_CARD_POINTS} ⚡`
                }
                style={{
                  boxShadow: isSelected
                    ? isBlessed
                      ? '0 10px 26px -10px rgba(245, 185, 66, 0.45)'
                      : '0 10px 26px -10px rgba(103, 212, 241, 0.4)'
                    : undefined,
                }}
                className={`group relative flex w-[8.8rem] shrink-0 flex-col justify-between rounded-lg border px-2.5 pb-2 pt-2 text-left transition-all duration-150 cursor-pointer ${
                  isSelected
                    ? `obs-reticle -translate-y-2 bg-[#1a2330] ${
                        isBlessed ? 'border-[#f5b942]' : 'border-[#67d4f1]'
                      }`
                    : canAfford
                      ? `${
                          isBlessed
                            ? 'border-[#f5b942]/65 bg-[#1a2330]/95'
                            : 'border-[#2a384a] bg-[#1a2330]/85 hover:border-[#67d4f1]/60'
                        } hover:-translate-y-1 hover:bg-[#1a2330]`
                      : 'border-[#2a384a]/80 bg-[#121821]/90 hover:border-[#f87171]/45'
                }`}
              >
                {/* Subtle epoch accent bar along top edge */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-1 top-0 h-0.5 rounded-full"
                  style={{
                    backgroundColor: isBlessed ? '#f5b942' : style.accentHex,
                    opacity: canAfford ? 0.9 : 0.45,
                  }}
                />

                {/* Top Row: Epoch badge + Stack multiplier + Cost badge */}
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`truncate rounded px-1.5 py-0.5 text-xs font-semibold leading-none ${style.badgeClass}`}
                    title={style.label}
                  >
                    {style.badge}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    {stackCount > 1 && (
                      <span
                        className={`font-display inline-flex items-center rounded border px-1.5 py-0.5 text-xs font-bold leading-none tabular-nums ${
                          isBlessed
                            ? 'border-[#f5b942]/70 bg-[#f5b942]/20 text-[#f5b942]'
                            : 'border-[#67d4f1]/70 bg-[#67d4f1]/20 text-[#67d4f1]'
                        }`}
                        title={`${stackCount}× gestapelt`}
                      >
                        ×{stackCount}
                      </span>
                    )}
                    <span
                      className={`font-display inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 text-xs font-bold leading-none tabular-nums ${
                        canAfford
                          ? 'bg-[#f5b942]/18 text-[#f5b942]'
                          : 'bg-[#f87171]/18 text-[#f87171]'
                      }`}
                    >
                      {effectiveCost}
                      <Zap className="h-3 w-3" />
                    </span>
                  </div>
                </div>

                {/* Middle Row: Icon + Card Title */}
                <div className="mt-2 flex items-center gap-1.5">
                  <span className="shrink-0 text-base leading-none">{def.icon}</span>
                  <span
                    className={`truncate text-xs font-semibold leading-tight ${
                      canAfford ? 'text-[#eef4fa]' : 'text-[#eef4fa]/85'
                    }`}
                  >
                    {def.label}
                  </span>
                </div>

                {/* Donor tag: which civ & settlement sacrificed this card */}
                {item.offeredByCivName && (
                  <div
                    className="mt-1 flex items-center gap-1 text-xs leading-none text-[#93a4b8]"
                    title={`Geopfert von ${item.offeredByCivName}${item.offeredBySettlementName ? ` · Stadt ${item.offeredBySettlementName}` : ''}${item.offeredReason ? ` — ${item.offeredReason}` : ''}`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: item.offeredByCivColor ?? '#67d4f1' }}
                    />
                    <span className="truncate">
                      {item.offeredByCivName}
                      {item.offeredBySettlementName ? ` · ${item.offeredBySettlementName}` : ''}
                    </span>
                  </div>
                )}

                {/* Bottom Row: Usage Hint + Blessed Marker */}
                <div className="mt-1.5 flex items-center justify-between gap-1 text-xs leading-none">
                  <span
                    className={`inline-flex items-center gap-0.5 truncate ${
                      def.usageMode === 'instant'
                        ? 'font-medium text-[#f87171]'
                        : 'text-[#93a4b8]'
                    }`}
                  >
                    <span>{usage.icon}</span>
                    <span className="truncate">
                      {isSelected && def.usageMode === 'instant'
                        ? 'Auslösen'
                        : usage.shortLabel}
                    </span>
                  </span>
                  {isBlessed && (
                    <span
                      className="font-display shrink-0 font-semibold text-[#f5b942]"
                      title="Geweihte Karte (−50 % Weltpunkte)"
                    >
                      ✨
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
