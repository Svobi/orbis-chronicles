import { dropArtifactOnCombatDeath, getArtifactBonusesForCiv, getCarrierCombatBonusForCiv } from './artifacts';
import { ITEM_META, RESOURCE_LABELS } from './data/catalog';
import { addGood, getGood } from './data/economyCatalog';
import { getDecreeModifiersForCiv } from './decrees';
import { executePhysicalBarterTrade } from './production';
import { SeededRng } from './rng';
import {
  Civilization,
  DilemmaEvent,
  DiplomacyRelation,
  DiplomacyStatus,
  MemoryEntry,
  ResourceType,
  Settlement,
  Tile,
  WorldState,
} from './types';
import { dot3 } from './vec3';

function pushMemory(list: MemoryEntry[], entry: MemoryEntry, maxLen = 14): void {
  list.unshift(entry);
  if (list.length > maxLen) list.length = maxLen;
}

export function getRelationKey(a: number, b: number): [number, number] {
  return a < b ? [a, b] : [b, a];
}

export function getOrCreateRelation(state: WorldState, civAId: number, civBId: number): DiplomacyRelation {
  const [a, b] = getRelationKey(civAId, civBId);
  let rel = state.diplomacy.find((r) => r.civAId === a && r.civBId === b);
  if (!rel) {
    const civA = state.civilizations.find((c) => c.id === a);
    const civB = state.civilizations.find((c) => c.id === b);
    // Initial chemistry based on cooperation & culture similarity
    let initScore = 5;
    if (civA && civB) {
      const coop = (civA.culture.cooperation + civB.culture.cooperation) * 0.18;
      const ecoDiff = Math.abs(civA.culture.ecology - civB.culture.ecology) * 0.08;
      initScore = Math.max(-45, Math.min(45, Math.round(coop - ecoDiff)));
    }
    rel = {
      civAId: a,
      civBId: b,
      score: initScore,
      status: scoreToStatus(initScore),
      tradesCount: 0,
      skirmishesCount: 0,
    };
    state.diplomacy.push(rel);
  }
  return rel;
}

export function scoreToStatus(score: number): DiplomacyStatus {
  if (score >= 60) return 'alliance';
  if (score >= 20) return 'trade';
  if (score <= -50) return 'conflict';
  if (score <= -20) return 'rivalry';
  return 'neutral';
}

export const DIPLOMACY_STATUS_META: Record<
  DiplomacyStatus,
  { label: string; icon: string; colorClass: string }
> = {
  alliance: { label: 'Bündnis', icon: '🤝', colorClass: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/40' },
  trade: { label: 'Handel', icon: '⚖️', colorClass: 'text-sky-300 bg-sky-500/15 border-sky-400/40' },
  neutral: { label: 'Neutral', icon: '🕊️', colorClass: 'text-slate-300 bg-slate-800/80 border-slate-700' },
  rivalry: { label: 'Rivalität', icon: '😠', colorClass: 'text-amber-300 bg-amber-500/15 border-amber-400/40' },
  conflict: { label: 'Konflikt', icon: '⚔️', colorClass: 'text-rose-300 bg-rose-500/15 border-rose-400/40' },
};

export interface DiplomacyHooks {
  onEffect: (kind: 'skirmish' | 'gift', tile: Tile, color: string) => void;
  onTicker: (
    icon: string,
    text: string,
    tile: Tile,
    extra?: { civId?: number; settlementId?: number; citizenId?: number },
  ) => void;
  onSoundCue: (cue: 'gift' | 'milestone' | 'terraform') => void;
  onWorldPoints: (delta: number) => void;
}

/** Scarce strategic deposits that neighbors genuinely covet & fight over. */
const SCARCE_RESOURCES: ResourceType[] = ['salt', 'freshwater', 'copper', 'iron', 'coal', 'gold', 'quartz', 'oil'];

/** A claimed, unsettled, non-depleted deposit tile owned by `civId`. */
function isClaimedDeposit(t: Tile, civId: number): boolean {
  return t.resource !== 'none' && t.resourceAmount > 0 && t.ownerCivId === civId && t.settlementId === null;
}

/** True if `owner` holds a scarce deposit near `rivalCap` that `rival` lacks anywhere in its own territory. */
function covetsDeposit(state: WorldState, owner: Civilization, rival: Civilization, rivalCap: Settlement): boolean {
  const capCenter = state.tiles[rivalCap.tileId].center;
  const rivalHas = new Set<ResourceType>();
  for (const t of state.tiles) if (t.ownerCivId === rival.id && t.resourceAmount > 0) rivalHas.add(t.resource);
  return state.tiles.some(
    (t) =>
      isClaimedDeposit(t, owner.id) &&
      SCARCE_RESOURCES.includes(t.resource) &&
      !rivalHas.has(t.resource) &&
      dot3(t.center, capCenter) > 0.84,
  );
}

/** Skirmish strength: base + guards + metalworking (tools/steel) + derived-tech & carrying champions' combat bonus + battle luck. */
export function computeCombatStrength(state: WorldState, civ: Civilization, cap: Settlement, rng: SeededRng): number {
  const guards = state.citizens.filter((c) => c.civId === civ.id && c.role === 'guard').length;
  const decreeMult = getDecreeModifiersForCiv(state.activeDecrees, civ.id).combatStrengthMult;
  const artBonus = getArtifactBonusesForCiv(state, civ);
  return (
    (10 +
      guards * 4 +
      (getGood(cap.goods, 'tools') > 0 ? 5 : 0) +
      (getGood(cap.goods, 'steel') > 0 ? 9 : 0) +
      artBonus.combatBonus +
      getCarrierCombatBonusForCiv(state, civ) +
      rng.range(0, 12)) *
    decreeMult
  );
}

/** Annual diplomacy drift, inter-civ trade item sharing, and border skirmishes (with artifact looting!). */
export function stepDiplomacyYearly(
  state: WorldState,
  rng: SeededRng,
  hooks: DiplomacyHooks,
): void {
  const civs = state.civilizations;
  if (civs.length < 2) return;

  for (let i = 0; i < civs.length; i++) {
    for (let j = i + 1; j < civs.length; j++) {
      const civA = civs[i];
      const civB = civs[j];
      const rel = getOrCreateRelation(state, civA.id, civB.id);
      const prevStatus = rel.status;

      const modA = getDecreeModifiersForCiv(state.activeDecrees, civA.id);
      const modB = getDecreeModifiersForCiv(state.activeDecrees, civB.id);
      const artA = getArtifactBonusesForCiv(state, civA);
      const artB = getArtifactBonusesForCiv(state, civB);

      // Drift from decrees, culture cooperation, harmony artifacts, and envy of OP artifacts
      const artCountA = state.artifacts.filter((a) => a.ownerCivId === civA.id).length;
      const artCountB = state.artifacts.filter((a) => a.ownerCivId === civB.id).length;
      const artifactEnvy = Math.abs(artCountA - artCountB) * 2.5;

      const legacySymp = state.activeLegacy === 'legacy_symphony';
      const drift =
        (modA.diplomacyRateBonus + modB.diplomacyRateBonus) * 0.6 +
        (civA.culture.cooperation + civB.culture.cooperation) * 0.04 +
        (artA.diplomacyBonus + artB.diplomacyBonus) * 0.5 +
        (legacySymp ? 2 : 0) -
        artifactEnvy +
        rng.range(-4, 4);

      rel.score = Math.max(-100, Math.min(100, Math.round(rel.score + drift)));
      rel.status = scoreToStatus(rel.score);

      const capA = state.settlements.find((s) => s.civId === civA.id);
      const capB = state.settlements.find((s) => s.civId === civB.id);
      if (!capA || !capB) continue;

      // Resource rivalry: non-allied neighbors drift toward conflict over scarce deposits near the other's capital
      if (rel.status !== 'alliance' && (covetsDeposit(state, civA, civB, capB) || covetsDeposit(state, civB, civA, capA))) {
        rel.score = Math.max(-100, rel.score - rng.int(5, 10));
        rel.status = scoreToStatus(rel.score);
      }

      // Announce diplomatic status transitions
      if (rel.status !== prevStatus) {
        const meta = DIPLOMACY_STATUS_META[rel.status];
        const msg = `${civA.name} & ${civB.name}: Verhältnis wechselt zu ${meta.label}!`;
        pushMemory(state.chronicle, { year: state.year, icon: meta.icon, text: msg }, 50);
        hooks.onTicker(meta.icon, msg, state.tiles[capA.tileId], { civId: civA.id });
      }

      // Friendly physical goods barter trade (scarcity-driven! Knowledge/items are RARELY shared to avoid tech-rush!)
      if ((rel.status === 'trade' || rel.status === 'alliance') && rng.chance(legacySymp ? 0.72 : 0.55)) {
        const traded = executePhysicalBarterTrade(state, civA, capA, civB, capB, rng, {
          onTicker: (icon, text, t, extra) => {
            if (t) hooks.onTicker(icon, text, t, extra);
          },
          onWorldPoints: (d) => hooks.onWorldPoints(d),
          onSoundCue: (c) => hooks.onSoundCue(c),
        });
        if (traded) {
          rel.tradesCount += 1;
        }

        // Strongly throttled knowledge/item transfer: ONLY on close Alliance and tiny 5% chance!
        if (rel.status === 'alliance' && rng.chance(0.05)) {
          const missingForB = civA.knownItems.filter((it) => !civB.knownItems.includes(it));
          const missingForA = civB.knownItems.filter((it) => !civA.knownItems.includes(it));
          if (missingForB.length > 0) {
            const shared = rng.pick(missingForB);
            civB.knownItems.push(shared);
            const msg = `Seltenes Bündnis-Geschenk: ${civA.name} teilt ${ITEM_META[shared].icon} ${ITEM_META[shared].label} mit ${civB.name}!`;
            pushMemory(state.chronicle, { year: state.year, icon: '🤝', text: msg }, 50);
            hooks.onTicker('🤝', msg, state.tiles[capB.tileId], { civId: civB.id });
          } else if (missingForA.length > 0) {
            const shared = rng.pick(missingForA);
            civA.knownItems.push(shared);
            const msg = `Seltenes Bündnis-Geschenk: ${civB.name} teilt ${ITEM_META[shared].icon} ${ITEM_META[shared].label} mit ${civA.name}!`;
            pushMemory(state.chronicle, { year: state.year, icon: '🤝', text: msg }, 50);
            hooks.onTicker('🤝', msg, state.tiles[capA.tileId], { civId: civA.id });
          }
        }
      }

      // Conflict skirmishes -> real risk of losing a citizen & having their unique artifact LOOTED!
      if (rel.status === 'conflict' && rng.chance(0.48)) {
        rel.skirmishesCount += 1;
        const fightersA = state.citizens.filter((c) => c.civId === civA.id);
        const fightersB = state.citizens.filter((c) => c.civId === civB.id);
        if (fightersA.length > 4 && fightersB.length > 4) {
          // Guards + metalworking (tools/steel) tilt the odds; battle luck still matters
          const aWon = computeCombatStrength(state, civA, capA, rng) >= computeCombatStrength(state, civB, capB, rng);
          const winnerCiv = aWon ? civA : civB;
          const loserCiv = aWon ? civB : civA;
          const winnerPool = aWon ? fightersA : fightersB;
          const loserPool = aWon ? fightersB : fightersA;

          const victor = winnerPool.find((c) => c.role === 'guard') ?? rng.pick(winnerPool);
          // If the losing civ carries an artifact on a citizen, there's a real 45% chance that keeper is in the clash!
          const artifactKeeper = loserPool.find((c) =>
            state.artifacts.some((a) => a.holderKind === 'citizen' && a.holderCitizenId === c.id),
          );
          const victim = artifactKeeper && rng.chance(0.45) ? artifactKeeper : rng.pick(loserPool);
          const clashTile = state.tiles[victim.tileId] ?? state.tiles[capA.tileId];

          // Drop & loot any artifact carried by the fallen citizen!
          const looted = dropArtifactOnCombatDeath(state, victim, victor, winnerCiv);
          state.citizens = state.citizens.filter((c) => c.id !== victim.id);

          hooks.onEffect('skirmish', clashTile, '#f43f5e');
          const lootNote =
            looted.length > 0 ? ` — UND erbeutet ein einzigartiges Artefakt!` : '';
          const msg = `Scharmützel: ${victor.name} (${winnerCiv.name}) besiegt ${victim.name} (${loserCiv.name})${lootNote}`;
          pushMemory(state.chronicle, { year: state.year, icon: '⚔️', text: msg }, 50);
          hooks.onTicker('⚔️', msg, clashTile, { civId: winnerCiv.id, citizenId: victor.id });
          if (looted.length > 0) hooks.onSoundCue('milestone');

          // Resource conquest: the winner seizes the loser's contested deposit closest to its own capital
          const winnerCapCenter = state.tiles[(aWon ? capA : capB).tileId].center;
          let targetTile: Tile | null = null;
          let bestDot = -2;
          for (const t of state.tiles) {
            if (!isClaimedDeposit(t, loserCiv.id)) continue;
            const d = dot3(t.center, winnerCapCenter);
            if (d > bestDot) {
              bestDot = d;
              targetTile = t;
            }
          }
          if (targetTile) {
            targetTile.ownerCivId = winnerCiv.id;
            state.dirtyTiles.add(targetTile.id);
            hooks.onEffect('skirmish', targetTile, winnerCiv.color);
            const conquestMsg = `⚔️ Eroberung! ${winnerCiv.name} erobert ${RESOURCE_LABELS[targetTile.resource]} von ${loserCiv.name}!`;
            pushMemory(state.chronicle, { year: state.year, icon: '⚔️', text: conquestMsg }, 50);
            hooks.onTicker('⚔️', conquestMsg, targetTile, { civId: winnerCiv.id });
          }
        }
      }
    }
  }
}

/** Generates a juicy contextual Dilemma Event for the player to resolve. */
export function maybeGenerateDilemma(state: WorldState, rng: SeededRng): DilemmaEvent | null {
  if (state.pendingDilemma !== null || state.civilizations.length === 0) return null;

  const civ = rng.pick(state.civilizations);
  const cap = state.settlements.find((s) => s.civId === civ.id);
  if (!cap) return null;

  // 1. Overzealous Sacrifice Dilemma when devotion >= 88
  if (civ.devotion >= 88 && rng.chance(0.35)) {
    return {
      id: `dilemma_zeal_${state.year}`,
      year: state.year,
      icon: '🔥',
      title: `Übereifriges Opfer in ${cap.name}`,
      body: `Das Volk ${civ.name} verehrt dich so tief (Zuneigung ${civ.devotion}), dass die Ältesten einen Großteil ihrer Wintervorräte am Altar opfern wollen.`,
      civId: civ.id,
      tileId: cap.tileId,
      choices: [
        {
          id: 'accept_big_offering',
          label: 'Das große Opfer annehmen',
          desc: 'Die Bewohner feiern deinen Segen, müssen aber sparsamer leben.',
          effectHint: '+32 ⚡ Weltpunkte · −14 Nahrung in der Stadt',
        },
        {
          id: 'decline_gently',
          label: '„Behaltet eure Ernte!“',
          desc: 'Du lehnst gnädig ab und ermutigst das Volk, für seine Kinder zu sorgen.',
          effectHint: '+12 Zufriedenheit · +15 Nahrung · +6 ⚡',
        },
      ],
    };
  }

  // 2. First Contact / Diplomatic Summit Dilemma when 2+ civs exist
  if (state.civilizations.length >= 2 && rng.chance(0.35)) {
    const other = state.civilizations.find((c) => c.id !== civ.id)!;
    return {
      id: `dilemma_diplomacy_${state.year}`,
      year: state.year,
      icon: '⚖️',
      title: `Gesandte zwischen ${civ.name} & ${other.name}`,
      body: `Späher von ${civ.name} und ${other.name} stehen sich an einem fruchtbaren Grenzfluss gegenüber. Beide blicken um ein Zeichen gen Himmel.`,
      civId: civ.id,
      otherCivId: other.id,
      tileId: cap.tileId,
      choices: [
        {
          id: 'encourage_trade',
          label: 'Friedlichen Handel inspirieren',
          desc: 'Beide Völker tauschen Werkzeuge & Geschichten.',
          effectHint: '+24 Diplomatie · +10 Wissen · +10 ⚡',
        },
        {
          id: 'favor_first_civ',
          label: `${civ.name} bevorzugen`,
          desc: 'Du schenkst ihnen fruchtbares Land — der Nachbar reagiert eifersüchtig.',
          effectHint: `${civ.name}: +14 Zuneigung · ${other.name}: −10 Zuneigung · −18 Diplomatie`,
        },
        {
          id: 'stay_silent',
          label: 'Schweigend beobachten',
          desc: 'Sie sollen ihr Schicksal ganz allein entscheiden.',
          effectHint: '+12 ⚡ Weltpunkte · leichter Kultur-Wandel',
        },
      ],
    };
  }

  // 3. Classic Cultural Crossroads Dilemma
  const variants: DilemmaEvent[] = [
    {
      id: `dilemma_forest_${state.year}`,
      year: state.year,
      icon: '🌲',
      title: `Der Alte Wald von ${cap.name}`,
      body: `Die Baumeister von ${civ.name} wollen uralte Bäume für größere Werkstätten fällen, doch die Naturfreunde warnen vor dem Zorn der Erde.`,
      civId: civ.id,
      tileId: cap.tileId,
      choices: [
        {
          id: 'protect_forest',
          label: 'Den Wald schützen',
          desc: 'Die Gemeinschaft lernt nachhaltigen Umgang mit der Natur.',
          effectHint: '+18 Ökologie · +8 Zufriedenheit · +8 ⚡',
        },
        {
          id: 'cut_timber',
          label: 'Bauholz freigeben',
          desc: 'Das Lager füllt sich rasch und der Ausbau schreitet voran.',
          effectHint: '+25 Holz · −15 Ökologie · +15 % Epochen-Fortschritt',
        },
      ],
    },
    {
      id: `dilemma_thinkers_${state.year}`,
      year: state.year,
      icon: '💡',
      title: `Junge Denker in ${civ.name}`,
      body: `Eine Gruppe neugieriger Jugendlicher hinterfragt alte Überlieferungen und will systematisch die Sterne und Naturgesetze vermessen.`,
      civId: civ.id,
      tileId: cap.tileId,
      choices: [
        {
          id: 'support_science',
          label: 'Den Wissensdrang segnen',
          desc: 'Schulen und Sternwarten gewinnen an Einfluss.',
          effectHint: '+18 Wissenschaft · +8 Intelligenz · +20 Wissen',
        },
        {
          id: 'honor_tradition',
          label: 'Tradition & Zusammenhalt wahren',
          desc: 'Die Gemeinschaft bleibt tief verwurzelt und dir treu ergeben.',
          effectHint: '−15 Wissenschaft · +10 Zuneigung · +12 ⚡',
        },
      ],
    },
  ];

  return rng.pick(variants);
}

function clampAxis(v: number): number {
  return Math.max(-100, Math.min(100, v));
}

function shiftHappiness(state: WorldState, civId: number, delta: number): void {
  for (const c of state.citizens) {
    if (c.civId === civId) c.needs.happiness = Math.max(0, Math.min(100, c.needs.happiness + delta));
  }
}

/**
 * Organic, self-resolving world event (no pop-up!): an inter-civ encounter, border tension, or cultural
 * crossroads where the civ(s) decide autonomously, weighted by their culture axes + luck.
 * Applies real effects and logs a Chronicle + Ticker entry. Returns false if nothing could happen.
 */
export function resolveAutonomousWorldEvent(state: WorldState, rng: SeededRng, hooks: DiplomacyHooks): boolean {
  const civ = state.civilizations.length > 0 ? rng.pick(state.civilizations) : null;
  const cap = civ ? state.settlements.find((s) => s.civId === civ.id) : undefined;
  if (!civ || !cap) return false;
  const capTile = state.tiles[cap.tileId];

  const log = (icon: string, text: string, effect: 'skirmish' | 'gift' | null) => {
    pushMemory(state.chronicle, { year: state.year, icon, text }, 50);
    hooks.onTicker(icon, text, capTile, { civId: civ.id });
    if (effect) hooks.onEffect(effect, capTile, effect === 'gift' ? '#34d399' : '#f43f5e');
  };

  const others = state.civilizations.filter(
    (c) => c.id !== civ.id && state.settlements.some((s) => s.civId === c.id),
  );
  if (others.length > 0 && rng.chance(0.45)) {
    const other = rng.pick(others);
    const otherCap = state.settlements.find((s) => s.civId === other.id)!;
    const rel = getOrCreateRelation(state, civ.id, other.id);
    const coop = (civ.culture.cooperation + other.culture.cooperation) / 2;

    if (rel.status === 'rivalry' || rel.status === 'conflict' || rng.chance(0.3)) {
      // Border tension: do the elders de-escalate or posture?
      if (coop * 0.4 + rel.score * 0.2 + rng.range(-30, 30) > 0) {
        rel.score = Math.min(100, rel.score + rng.int(6, 12));
        civ.culture.cooperation = clampAxis(civ.culture.cooperation + 4);
        other.culture.cooperation = clampAxis(other.culture.cooperation + 4);
        log('🕊️', `Grenzspannung: Die Ältesten von ${civ.name} und ${other.name} teilen Brot am Grenzstein — die Lage beruhigt sich.`, 'gift');
      } else {
        rel.score = Math.max(-100, rel.score - rng.int(8, 14));
        civ.culture.cooperation = clampAxis(civ.culture.cooperation - 4);
        shiftHappiness(state, other.id, -4);
        log('😠', `Grenzspannung: Krieger von ${civ.name} rücken drohend an die Grenze zu ${other.name} vor!`, 'skirmish');
      }
    } else if (coop * 0.5 + rel.score * 0.3 + rng.range(-30, 30) > 0) {
      // Encounter of traders: open exchange...
      rel.score = Math.min(100, rel.score + rng.int(10, 18));
      cap.stockpile.knowledge += 6;
      otherCap.stockpile.knowledge += 6;
      shiftHappiness(state, civ.id, 3);
      shiftHappiness(state, other.id, 3);
      log('⚖️', `Begegnung: Händler von ${civ.name} und ${other.name} tauschen Geschichten & Werkzeuge — Freundschaft keimt auf!`, 'gift');
    } else {
      // ...or distrust
      rel.score = Math.max(-100, rel.score - rng.int(6, 12));
      civ.culture.cooperation = clampAxis(civ.culture.cooperation - 3);
      log('🤨', `Begegnung: Späher von ${civ.name} misstrauen den Fremden aus ${other.name} und ziehen sich zurück.`, null);
    }
    rel.status = scoreToStatus(rel.score);
    return true;
  }

  if (rng.chance(0.5)) {
    // Cultural crossroads: protect the ancient forest or harvest timber?
    if (civ.culture.ecology * 0.5 + rng.range(-35, 35) > 0) {
      civ.culture.ecology = clampAxis(civ.culture.ecology + 10);
      shiftHappiness(state, civ.id, 6);
      log('🌲', `Der Alte Wald von ${cap.name}: ${civ.name} entscheidet sich, die uralten Bäume zu schützen.`, 'gift');
    } else {
      addGood(cap.goods, 'wood', 20);
      civ.culture.ecology = clampAxis(civ.culture.ecology - 10);
      civ.epochProgress = Math.min(100, civ.epochProgress + 8);
      log('🪓', `Der Alte Wald von ${cap.name}: ${civ.name} fällt die uralten Bäume für neue Werkstätten (+20 Holz).`, null);
    }
    return true;
  }

  // Cultural crossroads: embrace science or honor tradition?
  if (civ.culture.science * 0.5 + rng.range(-35, 35) > 0) {
    civ.culture.science = clampAxis(civ.culture.science + 10);
    civ.intelligence = Math.min(100, civ.intelligence + 5);
    cap.stockpile.knowledge += 15;
    log('💡', `Junge Denker in ${civ.name} vermessen die Sterne — das Volk umarmt die Wissenschaft (+15 Wissen)!`, 'gift');
  } else {
    civ.culture.science = clampAxis(civ.culture.science - 8);
    civ.devotion = Math.min(100, civ.devotion + 5);
    shiftHappiness(state, civ.id, 5);
    log('📜', `In ${civ.name} siegen die Ältesten: Tradition & Zusammenhalt bleiben heilig.`, null);
  }
  return true;
}
