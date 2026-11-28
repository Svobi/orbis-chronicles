import { useState } from 'react';
import {
  BookOpen,
  Brain,
  Coins,
  Crosshair,
  FlaskConical,
  HelpCircle,
  Lock,
  Sparkles,
  Vault,
} from 'lucide-react';
import {
  ARTIFACT_BY_ID,
  ARTIFACT_CATALOG,
  ARTIFACT_EPOCH_LABELS,
  ArtifactEpoch,
  ArtifactMeta,
  MAX_ARTIFACTS_PER_EPOCH,
  getArtifactBonusesForCiv,
  getArtifactSellValue,
  getArtifactsByEpoch,
  getOriginalPowerText,
} from '../sim/artifacts';
import { WorldEngine } from '../sim/engine';
import { ArtifactId, WorldArtifact } from '../sim/types';
import { ObservatoryDrawer } from './ObservatoryDrawer';

export interface ArtifactDrawerProps {
  engine: WorldEngine;
  onClose: () => void;
  onTrackArtifact: (artifact: WorldArtifact) => void;
  onStartDeployArtifact: (artifactId: ArtifactId) => void;
  onSellArtifact: (artifactId: ArtifactId) => void;
}

type EpochFilter = 'all' | ArtifactEpoch;

const EPOCHS: ArtifactEpoch[] = [1, 2, 3, 4, 5, 6];

export function ArtifactDrawer({
  engine,
  onClose,
  onTrackArtifact,
  onStartDeployArtifact,
  onSellArtifact,
}: ArtifactDrawerProps) {
  const [selectedEpoch, setSelectedEpoch] = useState<EpochFilter>('all');

  const state = engine.state;
  const deployedCount = state.artifacts.length;
  const vaultCount = state.discoveredArtifactIds.length;
  const soldCount = state.soldArtifactIds.length;
  const discoveredTotal = deployedCount + vaultCount + soldCount;

  const deployedById = new Map<ArtifactId, WorldArtifact>(state.artifacts.map((a) => [a.id, a]));
  const vaultSet = new Set<ArtifactId>(state.discoveredArtifactIds);
  const soldSet = new Set<ArtifactId>(state.soldArtifactIds);

  const vaultMetas = state.discoveredArtifactIds
    .map((id) => ARTIFACT_BY_ID.get(id))
    .filter((m): m is ArtifactMeta => Boolean(m));

  const filteredItems: ArtifactMeta[] =
    selectedEpoch === 'all'
      ? ARTIFACT_CATALOG.filter(
          (m) => deployedById.has(m.id) || vaultSet.has(m.id) || soldSet.has(m.id),
        )
      : getArtifactsByEpoch(selectedEpoch);

  const headerExtra = (
    <span className="font-display rounded-lg border border-[#f5b942]/45 bg-[#f5b942]/12 px-2.5 py-1 text-xs font-semibold tabular-nums text-[#f5b942]">
      {deployedCount} aktiv · {vaultCount} im Tresor · {discoveredTotal}/{ARTIFACT_CATALOG.length}{' '}
      entdeckt
    </span>
  );

  const renderArtifactCard = (meta: ArtifactMeta) => {
    const live = deployedById.get(meta.id) ?? null;
    const inVault = vaultSet.has(meta.id);
    const isSold = soldSet.has(meta.id);
    const playedInEpoch = state.artifactsPlayedByEpoch[meta.epoch] ?? 0;
    const sellValue = getArtifactSellValue(meta);

    // State 4: Redacted undiscovered Observatory slot
    if (!live && !inVault && !isSold) {
      return (
        <article
          key={meta.id}
          className="obs-card flex items-center gap-3 rounded-xl border border-[#2a384a]/65 bg-[#121821]/55 p-4 opacity-80"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#2a384a] bg-[#0b0f14] text-[#93a4b8]">
            <HelpCircle className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-sm font-semibold text-[#93a4b8]">???</h3>
              <span className="rounded-md border border-[#2a384a] bg-[#1a2330] px-2 py-0.5 text-xs font-medium text-[#93a4b8]">
                Epoche {meta.epoch} · {ARTIFACT_EPOCH_LABELS[meta.epoch]}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#93a4b8]">
              Unentdecktes Epoche-{meta.epoch}-Unikat · Absoluter Glücksfund
            </p>
          </div>
          <Lock className="h-4 w-4 shrink-0 text-[#93a4b8]/60" />
        </article>
      );
    }

    // State 3: Permanently sold record
    if (isSold && !live && !inVault) {
      return (
        <article
          key={meta.id}
          className="obs-card flex items-center justify-between gap-3 rounded-xl border border-[#2a384a]/70 bg-[#121821]/65 p-4 opacity-80"
        >
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#2a384a] bg-[#1a2330] text-2xl grayscale">
              {meta.icon}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display truncate text-sm font-semibold text-[#93a4b8]">
                  {meta.label}
                </h3>
                <span className="rounded-md border border-[#2a384a] bg-[#1a2330] px-2 py-0.5 text-xs font-medium text-[#93a4b8]">
                  Ep. {meta.epoch}
                </span>
              </div>
              <p className="mt-1 text-xs text-[#93a4b8]">
                Verkauft für{' '}
                <span className="font-display font-semibold tabular-nums text-[#f5b942]">
                  +{sellValue} ⚡
                </span>{' '}
                — dauerhaft aus dem Umlauf
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-md border border-[#2a384a] bg-[#1a2330] px-2.5 py-1 text-xs font-medium text-[#93a4b8]">
            Verkauft
          </span>
        </article>
      );
    }

    // State 2: In Vault (ready to deploy or sell)
    if (inVault && !live) {
      const check = engine.canDeployArtifact(meta.id);
      return (
        <article
          key={meta.id}
          className="obs-card obs-reticle flex flex-col justify-between gap-3.5 rounded-xl border border-[#f5b942]/50 bg-[#121821]/90 p-4"
        >
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border text-2xl"
                  style={{
                    borderColor: `${meta.colorHex}80`,
                    backgroundColor: `${meta.colorHex}18`,
                  }}
                >
                  {meta.icon}
                </div>
                <div className="min-w-0">
                  <h3 className="font-display truncate text-base font-semibold text-[#eef4fa]">
                    {meta.label}
                  </h3>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className="font-display rounded-md border border-[#f5b942]/50 bg-[#f5b942]/15 px-2 py-0.5 text-xs font-semibold tabular-nums text-[#f5b942]">
                      Ep. {meta.epoch} · gespielt {playedInEpoch}/{MAX_ARTIFACTS_PER_EPOCH}
                    </span>
                    <span className="rounded-md border border-[#67d4f1]/40 bg-[#67d4f1]/12 px-2 py-0.5 text-xs font-medium text-[#67d4f1]">
                      Im Tresor
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="rounded-lg border border-[#f5b942]/30 bg-[#f5b942]/8 p-3">
                <div className="font-display text-xs font-semibold text-[#f5b942]">
                  Original-Kraft (Unikat)
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#eef4fa]">
                  {getOriginalPowerText(meta)}
                </p>
              </div>
              <div className="rounded-lg border border-[#67d4f1]/30 bg-[#67d4f1]/8 p-3">
                <div className="flex items-center justify-between gap-1.5 text-xs font-semibold">
                  <span className="font-display flex min-w-0 items-center gap-1 text-[#67d4f1]">
                    <FlaskConical className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{meta.derivedTechName}</span>
                  </span>
                  <span className="font-display inline-flex shrink-0 items-center gap-0.5 tabular-nums text-[#93a4b8]">
                    <Brain className="h-3.5 w-3.5 text-[#67d4f1]" />
                    Int. {meta.requiredIntelligence}+
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#eef4fa]">
                  {meta.derivedSummary}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-[#2a384a] pt-3">
            <button
              type="button"
              disabled={!check.ok}
              onClick={() => onStartDeployArtifact(meta.id)}
              title={
                check.ok
                  ? `Platziere ${meta.label} auf einer freien Landkachel (−${meta.cost} ⚡)`
                  : check.reason
              }
              className={`font-display inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold tabular-nums transition ${
                check.ok
                  ? 'border-[#34d399]/60 bg-[#34d399]/18 text-[#eef4fa] hover:border-[#34d399] hover:bg-[#34d399]/28 cursor-pointer'
                  : 'border-[#2a384a] bg-[#1a2330]/60 text-[#93a4b8] cursor-not-allowed'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#34d399]" />
              <span>Auf der Welt einsetzen (−{meta.cost} ⚡)</span>
            </button>
            <button
              type="button"
              onClick={() => onSellArtifact(meta.id)}
              title={`Dauerhaft verkaufen für exakt 1/3 des Einsatzwerts (+${sellValue} ⚡)`}
              className="font-display inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#f5b942]/50 bg-[#f5b942]/12 px-3 py-1.5 text-xs font-semibold tabular-nums text-[#f5b942] transition hover:border-[#f5b942] hover:bg-[#f5b942]/22 cursor-pointer"
            >
              <Coins className="h-3.5 w-3.5 shrink-0" />
              <span>Verkaufen (+{sellValue} ⚡)</span>
            </button>
            {!check.ok && check.reason && (
              <p className="w-full text-xs text-[#f87171]">{check.reason}</p>
            )}
          </div>
        </article>
      );
    }

    // State 1: Live / Deployed on the 3D globe
    const ownerCiv =
      live && live.ownerCivId !== null
        ? state.civilizations.find((c) => c.id === live.ownerCivId) ?? null
        : null;
    const carrier =
      live && live.holderKind === 'citizen' && live.holderCitizenId !== null
        ? state.citizens.find((c) => c.id === live.holderCitizenId) ?? null
        : null;
    const holderSettlement =
      live && live.holderKind === 'settlement' && live.holderSettlementId !== null
        ? state.settlements.find((s) => s.id === live.holderSettlementId) ?? null
        : null;

    const researchPct =
      live && ownerCiv
        ? ownerCiv.derivedTechs.includes(meta.id)
          ? 100
          : live.researchByCiv[ownerCiv.id] ?? 0
        : 0;

    const ownerEffectiveInt = ownerCiv
      ? Math.round(
          ownerCiv.intelligence + getArtifactBonusesForCiv(state, ownerCiv).intelligenceBonus,
        )
      : null;
    const meetsInt =
      ownerEffectiveInt !== null && ownerEffectiveInt >= meta.requiredIntelligence;

    const civsWithDerived = state.civilizations.filter((c) => c.derivedTechs.includes(meta.id));

    return (
      <article
        key={meta.id}
        className="obs-card obs-reticle flex flex-col justify-between gap-3.5 rounded-xl border border-[#34d399]/45 p-4"
      >
        <div className="space-y-3">
          {/* Top Row: Icon, Title, Epoch Pill & Status */}
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex min-w-0 items-center gap-3">
              <div
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border text-2xl"
                style={{
                  borderColor: `${meta.colorHex}80`,
                  backgroundColor: `${meta.colorHex}18`,
                }}
              >
                {meta.icon}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h3 className="font-display truncate text-base font-semibold text-[#eef4fa]">
                    {meta.label}
                  </h3>
                  <span className="font-display rounded-md border border-[#2a384a] bg-[#1a2330] px-1.5 py-0.5 text-xs font-semibold tabular-nums text-[#93a4b8]">
                    Ep. {meta.epoch}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {live?.holderKind === 'dropped' ? (
                    <span className="rounded-md border border-[#f5b942]/55 bg-[#f5b942]/15 px-2 py-0.5 text-xs font-semibold text-[#f5b942]">
                      ✨ Liegt auf der Kugel
                    </span>
                  ) : live?.holderKind === 'citizen' && carrier ? (
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-[#34d399]/45 bg-[#34d399]/12 px-2 py-0.5 text-xs font-semibold text-[#34d399]">
                      {ownerCiv && (
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: ownerCiv.color }}
                        />
                      )}
                      <span>
                        Getragen von {carrier.name}
                        {ownerCiv ? ` (${ownerCiv.name})` : ''}
                      </span>
                    </span>
                  ) : holderSettlement ? (
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-[#67d4f1]/45 bg-[#67d4f1]/12 px-2 py-0.5 text-xs font-semibold text-[#67d4f1]">
                      {ownerCiv && (
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: ownerCiv.color }}
                        />
                      )}
                      <span>
                        In {holderSettlement.name}
                        {ownerCiv ? ` (${ownerCiv.name})` : ''}
                      </span>
                    </span>
                  ) : (
                    <span className="rounded-md border border-[#34d399]/45 bg-[#34d399]/12 px-2 py-0.5 text-xs font-semibold text-[#34d399]">
                      Auf dem Planeten aktiv
                    </span>
                  )}
                </div>
              </div>
            </div>

            {live && (
              <button
                type="button"
                onClick={() => onTrackArtifact(live)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#67d4f1]/50 bg-[#67d4f1]/15 px-2.5 py-1.5 text-xs font-semibold text-[#eef4fa] transition hover:border-[#67d4f1] hover:bg-[#67d4f1]/25 cursor-pointer"
                title="Kamera auf das Artefakt richten & Träger auswählen"
              >
                <Crosshair className="h-3.5 w-3.5 text-[#67d4f1]" />
                <span>Verfolgen</span>
              </button>
            )}
          </div>

          {/* Original OP Effect vs Derived Partial Tech */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded-lg border border-[#f5b942]/30 bg-[#f5b942]/8 p-3">
              <div className="font-display text-xs font-semibold text-[#f5b942]">
                Original-Kraft (Unikat)
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#eef4fa]">{getOriginalPowerText(meta)}</p>
            </div>

            <div className="rounded-lg border border-[#67d4f1]/30 bg-[#67d4f1]/8 p-3">
              <div className="flex items-center justify-between gap-1.5 text-xs font-semibold">
                <span className="font-display flex min-w-0 items-center gap-1 text-[#67d4f1]">
                  <FlaskConical className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{meta.derivedTechName}</span>
                </span>
                <span className="font-display inline-flex shrink-0 items-center gap-0.5 tabular-nums text-[#93a4b8]">
                  <Brain className="h-3.5 w-3.5 text-[#67d4f1]" />
                  Int. {meta.requiredIntelligence}+
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#eef4fa]">{meta.derivedSummary}</p>
            </div>
          </div>

          {/* Live Reverse-Engineering Progress Bar */}
          <div className="space-y-2 rounded-lg border border-[#2a384a] bg-[#121821]/75 p-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#93a4b8]">
                Teil-Forschung {ownerCiv ? `(${ownerCiv.name})` : ''}
              </span>
              <span
                className={`font-display font-semibold tabular-nums ${
                  researchPct >= 100
                    ? 'text-[#34d399]'
                    : live && ownerCiv && !meetsInt
                      ? 'text-[#f5b942]'
                      : 'text-[#67d4f1]'
                }`}
              >
                {live && ownerCiv
                  ? researchPct >= 100
                    ? '100 % — Entschlüsselt'
                    : meetsInt
                      ? `${Math.round(researchPct)} %`
                      : `Int. ${ownerEffectiveInt}/${meta.requiredIntelligence}`
                  : '0 %'}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#1a2330]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  researchPct >= 100 ? 'bg-[#34d399]' : 'bg-[#67d4f1]'
                }`}
                style={{ width: `${Math.max(0, Math.min(100, researchPct))}%` }}
              />
            </div>

            {civsWithDerived.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-xs text-[#93a4b8]">
                <span>Entschlüsselt von:</span>
                {civsWithDerived.map((c) => (
                  <span
                    key={c.id}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#34d399]/35 bg-[#34d399]/10 px-2 py-0.5 font-medium text-[#34d399]"
                  >
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: c.color }} />
                    {c.name}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Scrollable Provenance Chronicle */}
          <div className="space-y-1.5">
            <div className="font-display flex items-center gap-1.5 text-xs font-semibold text-[#93a4b8]">
              <BookOpen className="h-3.5 w-3.5 text-[#67d4f1]" />
              <span>Provenienz-Chronik</span>
            </div>
            {live && live.provenance.length > 0 && (
              <div className="max-h-28 space-y-1.5 overflow-y-auto pr-1">
                {live.provenance.map((entry, idx) => (
                  <div
                    key={`${entry.year}-${idx}`}
                    className="flex items-start gap-2 rounded-lg border border-[#2a384a]/80 bg-[#121821]/75 px-2.5 py-1.5 text-xs"
                  >
                    <span className="shrink-0 leading-none">{entry.icon}</span>
                    <span className="min-w-0 flex-1 leading-snug text-[#eef4fa]">
                      {entry.text}
                    </span>
                    <span className="font-display shrink-0 tabular-nums text-[#93a4b8]">
                      J. {entry.year}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <ObservatoryDrawer
      title="Epochen-Artefakte & Schatzkammer"
      subtitle="60 einzigartige physische Relikte (10 je Epoche 1–6). Reine Glücksfunde — max. 3 Einsätze pro Epoche oder Verkauf für 1/3 Einsatzwert."
      icon={<Sparkles className="h-5 w-5 text-[#f5b942]" />}
      headerExtra={headerExtra}
      maxWidthClass="max-w-5xl"
      onClose={onClose}
    >
      <div className="space-y-5">
        {/* Top Section — Artefakt-Tresor (Gefunden — Einsatzbereit) */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Vault className="h-4 w-4 text-[#f5b942]" />
              <h3 className="font-display text-sm font-semibold text-[#eef4fa]">
                Artefakt-Tresor (Gefunden — Einsatzbereit)
              </h3>
              <span className="font-display rounded-md border border-[#f5b942]/45 bg-[#f5b942]/12 px-2 py-0.5 text-xs font-semibold tabular-nums text-[#f5b942]">
                {vaultCount}
              </span>
            </div>
            <span className="font-display text-xs tabular-nums text-[#93a4b8]">
              Verfügbar: <strong className="text-[#f5b942]">{Math.floor(state.worldPoints)} ⚡</strong>
            </span>
          </div>

          {vaultMetas.length > 0 ? (
            <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
              {vaultMetas.map((meta) => renderArtifactCard(meta))}
            </div>
          ) : (
            <div className="rounded-xl border border-[#2a384a] bg-[#121821]/65 px-4 py-3 text-xs text-[#93a4b8]">
              Noch keine ungenutzten Artefakte im Tresor — deine Völker können jedes Jahr durch
              pures Glück ein einzigartiges Relikt ihrer aktuellen Epoche entdecken (höhere Chance
              bei Helden & ausgegrabenen Ruinen).
            </div>
          )}
        </section>

        {/* Epoch Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 border-y border-[#2a384a] py-3">
          <button
            type="button"
            onClick={() => setSelectedEpoch('all')}
            className={`font-display rounded-lg border px-3 py-1.5 text-xs font-semibold tabular-nums transition cursor-pointer ${
              selectedEpoch === 'all'
                ? 'border-[#67d4f1]/70 bg-[#67d4f1]/18 text-[#67d4f1]'
                : 'border-[#2a384a] bg-[#121821] text-[#93a4b8] hover:border-[#67d4f1]/45 hover:text-[#eef4fa]'
            }`}
          >
            Alle ({discoveredTotal}/60)
          </button>

          {EPOCHS.map((ep) => {
            const played = state.artifactsPlayedByEpoch[ep] ?? 0;
            const isFull = played >= MAX_ARTIFACTS_PER_EPOCH;
            const isActive = selectedEpoch === ep;
            return (
              <button
                key={ep}
                type="button"
                onClick={() => setSelectedEpoch(ep)}
                title={`Epoche ${ep}: ${ARTIFACT_EPOCH_LABELS[ep]} — ${played}/${MAX_ARTIFACTS_PER_EPOCH} Artefakte eingesetzt`}
                className={`font-display rounded-lg border px-2.5 py-1.5 text-xs font-semibold tabular-nums transition cursor-pointer ${
                  isActive
                    ? 'border-[#67d4f1]/70 bg-[#67d4f1]/18 text-[#67d4f1]'
                    : isFull
                      ? 'border-[#f5b942]/45 bg-[#121821] text-[#f5b942] hover:border-[#f5b942]'
                      : 'border-[#2a384a] bg-[#121821] text-[#93a4b8] hover:border-[#67d4f1]/45 hover:text-[#eef4fa]'
                }`}
              >
                Ep. {ep} ({played}/{MAX_ARTIFACTS_PER_EPOCH})
              </button>
            );
          })}
        </div>

        {/* Epoch Catalog / Active Overview Grid */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#93a4b8]">
            <span>
              {selectedEpoch === 'all'
                ? `Alle bisher entdeckten, eingesetzten oder verkauften Relikte (${discoveredTotal} von 60)`
                : `Epoche ${selectedEpoch} · ${ARTIFACT_EPOCH_LABELS[selectedEpoch]} — 10 einzigartige Relikte (${state.artifactsPlayedByEpoch[selectedEpoch] ?? 0}/${MAX_ARTIFACTS_PER_EPOCH} eingesetzt)`}
            </span>
          </div>

          {filteredItems.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {filteredItems.map((meta) => renderArtifactCard(meta))}
            </div>
          ) : (
            <div className="rounded-xl border border-[#2a384a] bg-[#121821]/65 p-5 text-center text-xs text-[#93a4b8]">
              Bisher wurde noch kein Epochen-Artefakt auf {state.planetName} gefunden. Wähle oben
              einen Epochen-Tab (Ep. 1–6), um die 10 mysteriösen Plätze jeder Epoche zu sehen.
            </div>
          )}
        </section>
      </div>
    </ObservatoryDrawer>
  );
}
