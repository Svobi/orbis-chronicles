import { INTERPLANETARY_BODY_IDS, materializeTiles } from './celestial';
import { SpaceHooks, pushSpaceMemory } from './colonies';
import { addGood, getMasteryEfficiency } from './data/economyCatalog';
import { advanceMastery } from './production';
import { SeededRng } from './rng';
import { AlienTechFragmentId, CelestialBody, WorldState, XenoSite } from './types';

export const XENO_FRAGMENT_META: Record<AlienTechFragmentId, { label: string; icon: string; desc: string }> = {
  xeno_propulsion: { label: 'Xeno-Antrieb', icon: '🛸', desc: 'Fragmente eines fremden Gravitationstriebwerks' },
  xeno_shields: { label: 'Xeno-Schilde', icon: '🛡️', desc: 'Schimmernde Feldemitter einer vergessenen Flotte' },
  xeno_terraforming: { label: 'Xeno-Terraforming', icon: '🌱', desc: 'Sporenkapseln, die ganze Welten begrünten' },
  xeno_cognition: { label: 'Xeno-Kognition', icon: '🧠', desc: 'Kristalline Denkmatrizen einer alten Intelligenz' },
};

/** Fixed fragment & lore per exoplanet (in placement order). */
const SITE_DEFS: Record<string, { name: string; lore: string; fragment: AlienTechFragmentId }[]> = {
  ares_exo: [
    {
      name: 'Rostkathedrale von Ares',
      lore: 'Ein halb verwehter Obelisk-Ring, dessen Kammern noch immer leise summen.',
      fragment: 'xeno_propulsion',
    },
    {
      name: 'Schildwacht am Staubmeer',
      lore: 'Ein gestürzter Turm, umgeben von gläsernem Sand — als hätte ein Feld hier Meteore abgewehrt.',
      fragment: 'xeno_shields',
    },
  ],
  pyros: [
    {
      name: 'Glutarchiv von Pyros',
      lore: 'Kristallsäulen im Lavafeld speichern Muster, die wie Gedanken pulsieren.',
      fragment: 'xeno_cognition',
    },
  ],
  kryos_ii: [
    {
      name: 'Eisgarten von Kryos',
      lore: 'Unter dem Eis ruhen Kapseln voller schlafender Sporen einer fremden Biosphäre.',
      fragment: 'xeno_terraforming',
    },
  ],
};

/**
 * Seeds every Xeno-Ruin of the home system from the deterministic exoplanet tile generator,
 * so sites exist before the worlds are discovered. Bodies that already carry tiles (older saves)
 * get the `xeno_relic` deposit & ruin landmark stamped onto the matching tile.
 */
export function seedXenoSites(worldSeed: number, bodies: CelestialBody[]): XenoSite[] {
  const sites: XenoSite[] = [];
  const rng = new SeededRng(worldSeed ^ 0x78656e6f);
  for (const bodyId of INTERPLANETARY_BODY_IDS) {
    const body = bodies.find((b) => b.id === bodyId);
    const defs = SITE_DEFS[bodyId];
    if (!body || !defs) continue;
    const fresh = materializeTiles(body, worldSeed);
    const ruinTiles = fresh.filter((t) => t.resource === 'xeno_relic');
    ruinTiles.forEach((rt, i) => {
      const def = defs[i % defs.length];
      const existing = body.tiles[rt.id];
      if (existing && existing.resource !== 'xeno_relic') {
        existing.resource = 'xeno_relic';
        existing.resourceAmount = rt.resourceAmount;
        existing.landmark = 'ancient_ruin';
      }
      sites.push({
        id: sites.length + 1,
        bodyId,
        tileId: rt.id,
        name: def.name,
        lore: def.lore,
        techFragment: def.fragment,
        excavationProgress: 0,
        hazardLevel: Number(rng.range(0.4, 0.85).toFixed(2)),
        excavatedByCivId: null,
        progressByCivId: {},
        recoveredByCivIds: [],
      });
    });
  }
  return sites;
}

/**
 * Yearly Xeno-Ruin excavation: every colony on a ruin's world digs (faster with a Xeno-Labor).
 * Below 25 % Xeno-Technologie, relics can discharge — hurting morale/colonists or burying progress —
 * yet every dig season teaches `xeno_craft`. Every civ digs on its own progress and recovers the
 * fragment at 100 % — so one ruin can serve every civ and nobody gets stuck in Epoch 7.
 */
export function stepXenoSitesYearly(state: WorldState, rng: SeededRng, hooks: SpaceHooks): void {
  const civById = new Map(state.civilizations.map((c) => [c.id, c]));
  for (const site of state.xenoSites) {
    const diggers = state.colonies.filter((c) => c.bodyId === site.bodyId && c.population > 0);
    for (const colony of diggers) {
      if (site.recoveredByCivIds.includes(colony.civId)) continue;
      const civ = civById.get(colony.civId);
      if (!civ) continue;
      const skill = civ.mastery.xeno_craft ?? 0;
      const lab = colony.buildings.includes('xeno_lab') ? 1.6 : 1;
      let gain = 4.5 * getMasteryEfficiency(skill) * lab;
      const note = (icon: string, text: string) => pushSpaceMemory(colony.chronicle, { year: state.year, icon, text }, 24);

      if (skill < 25 && rng.chance(site.hazardLevel * 0.32)) {
        if (rng.chance(0.5) && colony.population > 2) {
          colony.population -= 1;
          colony.morale = Math.max(0, colony.morale - 8);
          note('⚠️', `Unfall in der Ruine „${site.name}“: ein Grabungshelfer verloren.`);
        } else {
          gain = -12;
          colony.morale = Math.max(0, colony.morale - 4);
          note('⚠️', `Ein Stollen in „${site.name}“ stürzte ein — Grabungsfortschritt verschüttet.`);
        }
        civ.failedProductions += 1;
        hooks.onTicker('⚠️', `${colony.name} (${civ.name}): Ein Xeno-Relikt entlädt sich in „${site.name}“!`, null, {
          civId: civ.id,
        });
      }
      const progress = Number(Math.max(0, Math.min(100, (site.progressByCivId[civ.id] ?? 0) + gain)).toFixed(1));
      site.progressByCivId[civ.id] = progress;
      site.excavationProgress = Math.max(site.excavationProgress, progress);
      // Learning by Doing: every dig season — even a disaster — teaches Xeno-Technologie
      advanceMastery(state, civ, 'xeno_craft', 1.6, null, hooks);

      if (progress >= 100) {
        site.recoveredByCivIds.push(civ.id);
        if (site.excavatedByCivId === null) site.excavatedByCivId = civ.id;
        const frag = XENO_FRAGMENT_META[site.techFragment];
        if (!civ.alienTechs.includes(frag.label)) civ.alienTechs.push(frag.label);
        addGood(colony.goods, 'alien_alloy', 3);
        const body = state.celestialBodies.find((b) => b.id === site.bodyId);
        const msg = `🏛️ Xeno-Durchbruch! ${civ.name} legt „${site.name}“ auf ${body?.name ?? site.bodyId} frei und birgt ${frag.icon} ${frag.label} (+3 🛸 Alien-Legierung, +10 ⚡)`;
        note('🏛️', `„${site.name}“ vollständig freigelegt: ${frag.label}!`);
        pushSpaceMemory(state.chronicle, { year: state.year, icon: '🏛️', text: msg }, 50);
        hooks.onTicker('🏛️', msg, null, { civId: civ.id });
        hooks.onWorldPoints(10);
        hooks.onSoundCue('milestone');
      }
    }
  }
}
