import { describe, expect, it } from 'vitest';
import {
  ARTIFACT_BY_ID,
  ARTIFACT_CATALOG,
  ArtifactEpoch,
  MAX_ARTIFACTS_PER_EPOCH,
  getArtifactBonusesForCiv,
  getArtifactSellValue,
  getArtifactsByEpoch,
  getCarrierArtifactBonuses,
  getCarrierCombatBonusForCiv,
  getOriginalPowerText,
} from './artifacts';
import { createInitialDeck } from './cards';
import { WorldEngine } from './engine';
import { SeededRng } from './rng';
import { deserializeSaveFile, serializeSaveFile } from './saveLoad';
import { ArtifactId } from './types';

function freeLandTiles(engine: WorldEngine, count: number): number[] {
  return engine.state.tiles
    .filter((t) => !t.isWater && t.biome !== 'mountain' && t.settlementId === null)
    .slice(0, count)
    .map((t) => t.id);
}

describe('Epoch Artifacts Overhaul (60 Unique Artifacts, Vault, Max 3/Epoch & 1/3 Sell)', () => {
  it('defines exactly 60 unique artifacts with exactly 10 per Epoch 1..6 and scaled costs/intelligence', () => {
    expect(ARTIFACT_CATALOG.length).toBe(60);

    const uniqueIds = new Set(ARTIFACT_CATALOG.map((a) => a.id));
    expect(uniqueIds.size).toBe(60);

    const costRanges: Record<ArtifactEpoch, [number, number]> = {
      1: [55, 75],
      2: [80, 105],
      3: [110, 140],
      4: [145, 185],
      5: [190, 240],
      6: [250, 320],
    };
    const intRanges: Record<ArtifactEpoch, [number, number]> = {
      1: [28, 38],
      2: [40, 50],
      3: [52, 64],
      4: [65, 76],
      5: [78, 86],
      6: [86, 95],
    };

    const epochs: ArtifactEpoch[] = [1, 2, 3, 4, 5, 6];
    for (const ep of epochs) {
      const list = getArtifactsByEpoch(ep);
      expect(list.length).toBe(10);
      const [minCost, maxCost] = costRanges[ep];
      const [minInt, maxInt] = intRanges[ep];
      for (const meta of list) {
        expect(meta.cost).toBeGreaterThanOrEqual(minCost);
        expect(meta.cost).toBeLessThanOrEqual(maxCost);
        expect(meta.requiredIntelligence).toBeGreaterThanOrEqual(minInt);
        expect(meta.requiredIntelligence).toBeLessThanOrEqual(maxInt);
        expect(getArtifactSellValue(meta)).toBe(Math.floor(meta.cost / 3));
      }
    }

    // Verify all 7 canonical legendary IDs + user favorites are present
    const mustExist: ArtifactId[] = [
      'seed_of_life',
      'boots_of_swiftness',
      'healing_staff',
      'hammer_of_brutality',
      'crown_of_silence',
      'compass_of_worlds',
      'super_pickaxe',
      'golden_plow',
      'eternal_archive',
      'titans_anvil',
      'lyre_of_harmony',
      'star_forge',
      'prism_of_dawn',
      'starship_aurora',
    ];
    for (const id of mustExist) {
      expect(ARTIFACT_BY_ID.has(id)).toBe(true);
    }
  });

  it('enforces uniqueness: discovered, deployed, or sold artifacts can never be discovered or deployed again', () => {
    const engine = new WorldEngine({ seed: 7001, subdivisions: 3 });
    const [civTile, t1, t2] = freeLandTiles(engine, 5);
    expect(engine.performAction('spawn_civ', civTile).ok).toBe(true);
    const civ = engine.state.civilizations[0];
    civ.epoch = 1;
    engine.state.worldPoints = 1000;

    // Discover all 10 Epoch-1 artifacts via pure-luck discovery helper
    const found: ArtifactId[] = [];
    for (let i = 0; i < 10; i++) {
      const meta = engine.discoverEpochArtifactForCiv(civ);
      expect(meta).not.toBeNull();
      expect(meta!.epoch).toBe(1);
      expect(found).not.toContain(meta!.id);
      found.push(meta!.id);
    }

    // 11th discovery in Epoch 1 must return null (all 10 already claimed!)
    expect(engine.discoverEpochArtifactForCiv(civ)).toBeNull();

    // Deploy one and sell another — neither may ever be discovered or deployed again
    const deployedId = found[0];
    const soldId = found[1];
    expect(engine.deployArtifact(deployedId, t1).ok).toBe(true);
    expect(engine.sellArtifact(soldId).ok).toBe(true);

    expect(engine.isArtifactClaimed(deployedId)).toBe(true);
    expect(engine.isArtifactClaimed(soldId)).toBe(true);
    expect(engine.discoverEpochArtifactForCiv(civ)).toBeNull();

    // Trying to deploy either again fails
    expect(engine.deployArtifact(deployedId, t2).ok).toBe(false);
    expect(engine.deployArtifact(soldId, t2).ok).toBe(false);
  });

  it('enforces max 3 artifacts deployed per epoch while allowing deployment in other epochs', () => {
    const engine = new WorldEngine({ seed: 7002, subdivisions: 3 });
    const tiles = freeLandTiles(engine, 10);
    expect(engine.performAction('spawn_civ', tiles[0]).ok).toBe(true);
    engine.state.worldPoints = 2000;

    const ep1Ids: ArtifactId[] = ['seed_of_life', 'flint_of_dawn', 'boots_of_swiftness', 'healing_staff'];
    const ep2Id: ArtifactId = 'super_pickaxe';
    engine.state.discoveredArtifactIds.push(...ep1Ids, ep2Id);

    expect(MAX_ARTIFACTS_PER_EPOCH).toBe(3);

    // First 3 Epoch-1 deployments succeed
    for (let i = 0; i < 3; i++) {
      const res = engine.deployArtifact(ep1Ids[i], tiles[i + 1]);
      expect(res.ok).toBe(true);
    }
    expect(engine.state.artifactsPlayedByEpoch[1]).toBe(3);

    // 4th Epoch-1 artifact must be rejected with clear 3/3 + sell hint
    const fourthCheck = engine.canDeployArtifact(ep1Ids[3]);
    expect(fourthCheck.ok).toBe(false);
    expect(fourthCheck.reason).toContain('3/3');
    expect(fourthCheck.reason).toContain('verkaufen');

    const fourthDeploy = engine.deployArtifact(ep1Ids[3], tiles[5]);
    expect(fourthDeploy.ok).toBe(false);
    expect(engine.state.artifacts.length).toBe(3);

    // Deploying an Epoch-2 artifact still succeeds!
    const ep2Deploy = engine.deployArtifact(ep2Id, tiles[6]);
    expect(ep2Deploy.ok).toBe(true);
    expect(engine.state.artifactsPlayedByEpoch[2]).toBe(1);
    expect(engine.state.artifacts.length).toBe(4);
  });

  it('sells a discovered artifact for exact Math.floor(cost / 3) World Points and marks it permanently sold', () => {
    const engine = new WorldEngine({ seed: 7003, subdivisions: 3 });
    const meta = ARTIFACT_BY_ID.get('starship_aurora')!;
    const expectedPayout = Math.floor(meta.cost / 3);
    engine.state.worldPoints = 10;
    engine.state.discoveredArtifactIds.push(meta.id);

    const sellRes = engine.sellArtifact(meta.id);
    expect(sellRes.ok).toBe(true);
    expect(engine.state.worldPoints).toBe(10 + expectedPayout);
    expect(engine.state.discoveredArtifactIds).not.toContain(meta.id);
    expect(engine.state.soldArtifactIds).toContain(meta.id);

    // Cannot sell a second time
    const sellAgain = engine.sellArtifact(meta.id);
    expect(sellAgain.ok).toBe(false);
    expect(engine.state.worldPoints).toBe(10 + expectedPayout);
  });

  it('computes new artifact bonuses (combat, worldPointsPerYear, co2Reduction, spaceProgressMult) cleanly', () => {
    const engine = new WorldEngine({ seed: 7004, subdivisions: 3 });
    const [civTile] = freeLandTiles(engine, 2);
    expect(engine.performAction('spawn_civ', civTile).ok).toBe(true);
    const civ = engine.state.civilizations[0];
    const keeper = engine.state.citizens[0];

    engine.state.artifacts.push(
      {
        id: 'hammer_of_brutality',
        holderKind: 'citizen',
        tileId: keeper.tileId,
        pos: { ...keeper.pos },
        holderCitizenId: keeper.id,
        holderSettlementId: null,
        ownerCivId: civ.id,
        researchByCiv: {},
        provenance: [],
      },
      {
        id: 'starship_aurora',
        holderKind: 'citizen',
        tileId: keeper.tileId,
        pos: { ...keeper.pos },
        holderCitizenId: keeper.id,
        holderSettlementId: null,
        ownerCivId: civ.id,
        researchByCiv: {},
        provenance: [],
      },
      {
        id: 'atmo_scrubber',
        holderKind: 'citizen',
        tileId: keeper.tileId,
        pos: { ...keeper.pos },
        holderCitizenId: keeper.id,
        holderSettlementId: null,
        ownerCivId: civ.id,
        researchByCiv: {},
        provenance: [],
      },
    );

    // Originals help only their carrier, and only with personal powers (combat here)
    const civOnly = getArtifactBonusesForCiv(engine.state, civ);
    expect(civOnly.combatBonus).toBe(0);
    expect(civOnly.spaceProgressMult).toBe(1);
    expect(civOnly.worldPointsPerYear).toBe(0);
    const carrier = getCarrierArtifactBonuses(engine.state).get(keeper.id)!;
    expect(carrier.combatBonus).toBe(26);
    expect(carrier.spaceProgressMult).toBe(1);
    expect(carrier.worldPointsPerYear).toBe(0);
    expect(getCarrierArtifactBonuses(engine.state).has(engine.state.citizens[1].id)).toBe(false);
    expect(getCarrierCombatBonusForCiv(engine.state, civ)).toBe(26);

    // Civ-wide bonuses come from the researched derived techs
    civ.derivedTechs.push('hammer_of_brutality', 'starship_aurora', 'atmo_scrubber');
    const b = getArtifactBonusesForCiv(engine.state, civ);
    expect(b.combatBonus).toBe(8);
    expect(b.diplomacyBonus).toBe(-2);
    expect(b.spaceProgressMult).toBeCloseTo(1.4, 5);
    expect(b.worldPointsPerYear).toBe(6);
    expect(b.co2Reduction).toBe(10);
  });

  it('describes an original by what it gives its carrier', () => {
    const boots = ARTIFACT_BY_ID.get('boots_of_swiftness')!;
    expect(getOriginalPowerText(boots)).toBe('Legendäre Lederschuhe — Träger: +85 % Lauftempo');
    const archive = ARTIFACT_BY_ID.get('eternal_archive')!;
    expect(getOriginalPowerText(archive)).toMatch(/kein persönlicher Effekt/);
  });

  it('preserves discoveredArtifactIds, soldArtifactIds, and artifactsPlayedByEpoch across Save/Load round-trip', () => {
    const engine = new WorldEngine({ seed: 7005, subdivisions: 3 });
    const tiles = freeLandTiles(engine, 5);
    expect(engine.performAction('spawn_civ', tiles[0]).ok).toBe(true);
    engine.state.worldPoints = 1000;
    engine.state.discoveredArtifactIds.push('boots_of_swiftness', 'hammer_of_brutality', 'golden_plow');

    expect(engine.deployArtifact('boots_of_swiftness', tiles[1]).ok).toBe(true);
    expect(engine.sellArtifact('hammer_of_brutality').ok).toBe(true);

    const deck = createInitialDeck(new SeededRng(7005));
    const json = serializeSaveFile(engine.state, deck);
    const loaded = deserializeSaveFile(json);

    expect(loaded.world.discoveredArtifactIds).toEqual(['golden_plow']);
    expect(loaded.world.soldArtifactIds).toEqual(['hammer_of_brutality']);
    expect(loaded.world.artifactsPlayedByEpoch[1]).toBe(1);
    expect(loaded.world.artifacts.map((a) => a.id)).toEqual(['boots_of_swiftness']);
  });
});
