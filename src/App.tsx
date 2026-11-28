import { useCallback, useEffect, useRef, useState } from 'react';
import { MidiMusicEngine } from './audio/musicSequencer';
import { SceneController } from './render/sceneController';
import { ARTIFACT_BY_ID } from './sim/artifacts';
import {
  CardDeckState,
  FATE_CARD_BY_ID,
  RECYCLE_CARD_POINTS,
  addBonusCardToHand,
  blessRandomHandCard,
  consumeHandCard,
  createInitialDeck,
  drawStarterCardIds,
  getCardCount,
  getEffectiveCardCost,
  recycleHandCard,
} from './sim/cards';
import { RESOURCE_LABELS } from './sim/data/catalog';
import { MAX_DEPOSIT_RARITY, getDepositRarityMeta } from './sim/data/economyCatalog';
import { DECREE_BY_ID, getDecreeUpkeepPerYear } from './sim/decrees';
import {
  CREATION_POWER_BY_ID,
  getCreationPowerCooldownRemaining,
  getCreationPowerCost,
} from './sim/creationPowers';
import { WorldEngine } from './sim/engine';
import { SeededRng } from './sim/rng';
import { deserializeSaveFile, serializeSaveFile } from './sim/saveLoad';
import { readSave, writeSave } from './sim/saveStore';
import {
  ArtifactId,
  CelestialBodyId,
  Citizen,
  LegacyBonusId,
  OffworldColony,
  OverlayMode,
  PlanetSize,
  PlanetType,
  ResourceType,
  SelectionTarget,
  WorldActionId,
  WorldArtifact,
  WorldState,
} from './sim/types';
import { Vec3 } from './sim/vec3';
import { PLANET_RADIUS, getPlanetRadius } from './sim/worldGen';
import { ActionToolbar } from './ui/ActionToolbar';
import { ArtifactDrawer } from './ui/ArtifactDrawer';
import { CreationDrawer } from './ui/CreationDrawer';
import { DecreeDrawer } from './ui/DecreeDrawer';
import { EventModal } from './ui/EventModal';
import { InspectorPanel } from './ui/InspectorPanel';
import { LiveTicker } from './ui/LiveTicker';
import { MissionDrawer } from './ui/MissionDrawer';
import { MuseumDrawer } from './ui/MuseumDrawer';
import { CivOverviewDrawer } from './ui/CivOverviewDrawer';
import { NewWorldModal } from './ui/NewWorldModal';
import { LoadGameModal } from './ui/LoadGameModal';
import { GameSettings, SettingsModal, loadSettings, saveSettings } from './ui/SettingsModal';
import { TopHud } from './ui/TopHud';
import { WelcomeModal, isWelcomeDismissed, setWelcomeDismissed } from './ui/WelcomeModal';
import { XenoDiplomacyDrawer } from './ui/XenoDiplomacyDrawer';
import type { XenoDiplomacyAction } from './sim/alienPowers';

export type ActiveDrawer = 'decrees' | 'creation' | 'artifacts' | 'museum' | 'civs' | 'space' | 'xeno' | null;

interface ToastState {
  id: number;
  ok: boolean;
  message: string;
}

/** Famine alert: health < 25 caused by starvation, dehydration or freezing. */
function isCriticalSurvivalCitizen(c: Citizen): boolean {
  return c.needs.health < 25 && (c.needs.food < 15 || c.needs.thirst < 15 || c.needs.warmth <= 8);
}

export function App() {
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<WorldEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new WorldEngine();
  }
  const deckRngRef = useRef<SeededRng | null>(null);
  if (!deckRngRef.current) {
    deckRngRef.current = new SeededRng(engineRef.current.state.seed ^ 0x4f726269);
  }

  const sceneRef = useRef<SceneController | null>(null);
  const musicRef = useRef<MidiMusicEngine | null>(null);

  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const settingsRef = useRef<GameSettings>(settings);
  settingsRef.current = settings;

  const [deck, setDeck] = useState<CardDeckState>(() => createInitialDeck(deckRngRef.current!));
  const deckRef = useRef<CardDeckState>(deck);
  deckRef.current = deck;

  const [selectedHandUid, setSelectedHandUid] = useState<string | null>(null);
  const selectedHandUidRef = useRef<string | null>(selectedHandUid);
  selectedHandUidRef.current = selectedHandUid;

  const [pendingDeployArtifactId, setPendingDeployArtifactId] = useState<ArtifactId | null>(null);
  const pendingDeployArtifactIdRef = useRef<ArtifactId | null>(pendingDeployArtifactId);
  pendingDeployArtifactIdRef.current = pendingDeployArtifactId;

  const [pendingCreationPowerId, setPendingCreationPowerId] = useState<string | null>(null);
  const pendingCreationPowerIdRef = useRef<string | null>(pendingCreationPowerId);
  pendingCreationPowerIdRef.current = pendingCreationPowerId;
  // Action waiting for a confirming 2nd click because it would overwrite/destroy an existing deposit
  const pendingOverwriteRef = useRef<{ sourceKey: string; tileId: number } | null>(null);

  const [activeDrawer, setActiveDrawer] = useState<ActiveDrawer>(null);
  const [decreeInitialCivId, setDecreeInitialCivId] = useState<number | null>(null);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [loadOpen, setLoadOpen] = useState<boolean>(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const autosaveBusyRef = useRef<boolean>(false);
  const [welcomeDismissed, setWelcomeDismissedState] = useState<boolean>(() => isWelcomeDismissed());
  const [welcomeOpen, setWelcomeOpen] = useState<boolean>(() => !isWelcomeDismissed());
  const [welcomeFromHelp, setWelcomeFromHelp] = useState<boolean>(false);
  const [overlayMode, setOverlayMode] = useState<OverlayMode>('normal');
  const [speed, setSpeed] = useState<number>(0);
  const [viewMode, setViewMode] = useState<'surface' | 'system' | 'galaxy'>('surface');
  const selectBodyFromMapRef = useRef<(bodyId: CelestialBodyId) => void>(() => {});
  const selectSystemFromGalaxyRef = useRef<(systemId: string) => void>(() => {});
  const lastNonZeroSpeedRef = useRef<number>(1);
  const lastAutosaveYearRef = useRef<number>(0);
  const speedBeforeDilemmaRef = useRef<number | null>(null);
  const [selection, setSelection] = useState<SelectionTarget>(null);
  const [followCitizenId, setFollowCitizenId] = useState<number | null>(null);
  const [newWorldOpen, setNewWorldOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const civCycleIdxRef = useRef<number>(0);

  // Audio UI mirror state
  const [musicPlaying, setMusicPlaying] = useState<boolean>(false);
  const [musicMuted, setMusicMuted] = useState<boolean>(!settings.musicEnabled);
  const [musicTrackLabel, setMusicTrackLabel] = useState<string>('Sphärenklang');
  const orbitalFactorRef = useRef<number>(0.45);

  // Lightweight ~6 Hz UI refresh ticker
  const [, setUiTick] = useState<number>(0);
  const bumpUi = useCallback(() => setUiTick((n) => (n + 1) % 1_000_000), []);

  // Derived activeAction from selected Fate Card in hand
  const selectedCard = selectedHandUid
    ? deck.hand.find((h) => h.uid === selectedHandUid) ?? null
    : null;
  const activeAction: WorldActionId = selectedCard
    ? FATE_CARD_BY_ID.get(selectedCard.defId)?.actionId ?? 'inspect'
    : 'inspect';
  const activeActionRef = useRef<WorldActionId>(activeAction);
  activeActionRef.current = activeAction;

  const showToast = useCallback((ok: boolean, message: string) => {
    if (!message) return;
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), ok, message });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  const syncMusicContext = useCallback(() => {
    const music = musicRef.current;
    const engine = engineRef.current;
    if (!music || !engine) return;
    const state = engine.state;
    const maxEpoch =
      state.civilizations.length > 0
        ? Math.max(...state.civilizations.map((c) => c.epoch))
        : 1;
    const avgHappy =
      state.citizens.length > 0
        ? state.citizens.reduce((sum, c) => sum + c.needs.happiness, 0) / state.citizens.length
        : 65;
    const mood: 'calm' | 'golden' | 'crisis' =
      avgHappy < 40 || state.activeDroughtYears > 0 || state.activeStormYears > 0
        ? 'crisis'
        : avgHappy > 78
          ? 'golden'
          : 'calm';
    music.setContext({
      epoch: maxEpoch,
      orbitalFactor: settingsRef.current.orbitalAudioMix ? orbitalFactorRef.current : 0.25,
      mood,
    });
    const label = music.getCurrentTrackLabel();
    setMusicTrackLabel((prev) => (prev === label ? prev : label));
  }, []);

  // Mount SceneController & MidiMusicEngine once
  useEffect(() => {
    const container = canvasHostRef.current;
    const engine = engineRef.current;
    if (!container || !engine) return;

    const music = new MidiMusicEngine();
    musicRef.current = music;
    music.setVolume(settingsRef.current.musicVolume);
    music.setMuted(!settingsRef.current.musicEnabled);
    setMusicMuted(!settingsRef.current.musicEnabled);
    setMusicPlaying(music.isPlaying());
    setMusicTrackLabel(music.getCurrentTrackLabel());

    engine.onSoundCue = (cue) => {
      if (settingsRef.current.sfxEnabled) {
        music.playCue(cue);
      }
    };

    engine.onCardSacrificed = (cardDefId, civ, blessed, reason, settlementId, settlementName) => {
      const card = FATE_CARD_BY_ID.get(cardDefId);
      const nextDeck = addBonusCardToHand(deckRef.current, cardDefId, blessed, {
        civId: civ.id,
        civName: civ.name,
        civColor: civ.color,
        settlementId,
        settlementName,
        reason,
      });
      if (nextDeck === deckRef.current) {
        // Hand full (or duplicate Unique): the offering dissolves into World Points instead
        engine.state.worldPoints += RECYCLE_CARD_POINTS;
        if (card) {
          showToast(true, `🔥 ${civ.name} opfert ${card.icon} „${card.label}“ — Hand voll, aufgelöst in +${RECYCLE_CARD_POINTS} ⚡.`);
        }
      } else {
        deckRef.current = nextDeck;
        setDeck(nextDeck);
        if (card) {
          showToast(
            true,
            `✨ ${civ.name}${settlementName ? ` (${settlementName})` : ''} opfert dir ${card.icon} „${card.label}“${blessed ? ' (✨ Geweiht −50 % ⚡)' : ''} direkt in deine Hand!`,
          );
        }
      }
      bumpUi();
    };

    engine.onCardBlessed = (civ) => {
      const rng = deckRngRef.current;
      if (!rng) return;
      const { deck: nextDeck, blessedCardLabel } = blessRandomHandCard(deckRef.current, rng);
      if (blessedCardLabel) {
        setDeck(nextDeck);
        showToast(
          true,
          `✨ Großes Opfer von ${civ.name}: ${blessedCardLabel} wurde geweiht (−50 % ⚡)!`,
        );
        bumpUi();
      }
    };

    engine.onArtifactFound = (meta, civ) => {
      showToast(
        true,
        `✨ Glücksfund! ${civ.name} entdeckt ${meta.icon} „${meta.label}“ (Ep. ${meta.epoch}) — bereit in deiner Artefakt-Kammer!`,
      );
      bumpUi();
    };

    const scene = new SceneController(container, engine, {
      onSelect: (target: SelectionTarget) => {
        setSelection(target);
        setFollowCitizenId((prev) => {
          if (target?.kind === 'citizen' && prev === target.id) return prev;
          return null;
        });
      },
      onTileAction: (tileId: number) => {
        const checkOverwriteConfirmation = (sourceKey: string, actionId: WorldActionId): boolean => {
          const overwriteWarning = engine.getOverwriteWarning(actionId, tileId);
          const pending = pendingOverwriteRef.current;
          if (overwriteWarning && (pending?.sourceKey !== sourceKey || pending.tileId !== tileId)) {
            pendingOverwriteRef.current = { sourceKey, tileId };
            showToast(false, `${overwriteWarning} Zum Ersetzen nochmal auf dieselbe Kachel klicken.`);
            return true;
          }
          pendingOverwriteRef.current = null;
          return false;
        };

        // Artifact vault placement mode takes precedence over Fate Cards
        const deployArtId = pendingDeployArtifactIdRef.current;
        if (deployArtId !== null) {
          pendingOverwriteRef.current = null;
          const result = engine.deployArtifact(deployArtId, tileId);
          showToast(result.ok, result.message);
          if (result.ok) {
            setPendingDeployArtifactId(null);
          }
          bumpUi();
          return;
        }

        // World-Spirit Creation Power placement mode
        const creationPowerId = pendingCreationPowerIdRef.current;
        if (creationPowerId !== null) {
          const power = CREATION_POWER_BY_ID.get(creationPowerId);
          if (power && checkOverwriteConfirmation(`power:${creationPowerId}`, power.actionId)) {
            return;
          }
          const result = engine.executeCreationPower(creationPowerId, tileId);
          showToast(result.ok, result.message);
          if (result.ok) {
            setPendingCreationPowerId(null);
          }
          bumpUi();
          return;
        }

        const currentAction = activeActionRef.current;
        const handUid = selectedHandUidRef.current;
        if (currentAction === 'inspect' || !handUid) return;
        const handCard = deckRef.current.hand.find((h) => h.uid === handUid);
        const cardDef = handCard ? FATE_CARD_BY_ID.get(handCard.defId) : undefined;
        if (cardDef?.usageMode === 'instant') return;

        // Playing a resource card onto an existing deposit of the SAME resource upgrades its Rarity tier!
        if (handCard && cardDef?.category === 'resource' && currentAction.startsWith('spawn_')) {
          const cardResource = currentAction.slice('spawn_'.length) as ResourceType;
          const targetTile = engine.getActiveTiles()[tileId];
          if (targetTile && targetTile.resource === cardResource) {
            pendingOverwriteRef.current = null;
            const currentRarity = Math.max(0, targetTile.depositRarity ?? 0);
            if (currentRarity >= MAX_DEPOSIT_RARITY) {
              const maxMeta = getDepositRarityMeta(MAX_DEPOSIT_RARITY);
              showToast(
                false,
                `${RESOURCE_LABELS[targetTile.resource]} ist bereits ${maxMeta.icon} ${maxMeta.label} (maximale Stufe).`,
              );
              return;
            }
            const nextMeta = getDepositRarityMeta(currentRarity + 1);
            const stackCount = getCardCount(handCard);
            if (stackCount < nextMeta.cardsRequired) {
              showToast(
                false,
                `Für ${nextMeta.icon} ${nextMeta.label} werden ${nextMeta.cardsRequired}× ${cardDef.icon} ${cardDef.label} im Stapel benötigt (aktuell ${stackCount}/${nextMeta.cardsRequired}).`,
              );
              return;
            }
            const costOverride = getEffectiveCardCost(handCard);
            const upgradeResult = engine.upgradeDepositRarity(
              tileId,
              handCard.defId,
              handCard.offeredByCivId,
              costOverride,
            );
            showToast(upgradeResult.ok, upgradeResult.message);
            if (upgradeResult.ok) {
              setSelectedHandUid(null);
              const nextDeck = consumeHandCard(deckRef.current, handUid, nextMeta.cardsRequired);
              deckRef.current = nextDeck;
              setDeck(nextDeck);
            }
            bumpUi();
            return;
          }
        }

        // Replacing an active deposit (water/food card or terrain/landmark/meteor) needs a 2nd click on the same tile
        if (checkOverwriteConfirmation(`card:${handUid}`, currentAction)) {
          return;
        }

        const wasFirstCiv = engine.state.civilizations.length === 0 && currentAction === 'spawn_civ';
        const costOverride = handCard ? getEffectiveCardCost(handCard) : undefined;
        const result = engine.performAction(currentAction, tileId, costOverride, handCard?.offeredByCivId);
        showToast(result.ok, result.message);
        if (result.ok) {
          setSelectedHandUid(null);
          let nextDeck = consumeHandCard(deckRef.current, handUid);
          if (wasFirstCiv) {
            // Urzeit-Startpaket: the founding pioneers share 2 Epoch-1 essentials, and time starts flowing
            const starterIds = drawStarterCardIds(deckRngRef.current!);
            for (const id of starterIds) nextDeck = addBonusCardToHand(nextDeck, id);
            setSpeed(1);
            const labels = starterIds.map((id) => {
              const def = FATE_CARD_BY_ID.get(id);
              return def ? `${def.icon} ${def.label}` : id;
            });
            showToast(true, `${result.message} Die Pioniere schenken dir ein Urzeit-Startpaket: ${labels.join(' + ')}!`);
          }
          deckRef.current = nextDeck;
          setDeck(nextDeck);
        }
        bumpUi();
      },
      onCameraAltitudeChange: (orbitalFactor: number) => {
        orbitalFactorRef.current = orbitalFactor;
        syncMusicContext();
      },
      onSelectBodyFromSystemMap: (bodyId: CelestialBodyId) => selectBodyFromMapRef.current(bodyId),
      onSelectSystemFromGalaxyMap: (systemId: string) => selectSystemFromGalaxyRef.current(systemId),
    });
    sceneRef.current = scene;
    scene.applyVisualSettings({
      showClouds: settingsRef.current.showClouds,
      showAtmosphere: settingsRef.current.showAtmosphere,
      enableBloom: settingsRef.current.enableBloom,
      cameraSensitivity: settingsRef.current.cameraSensitivity,
    });

    // Initial fly to starting capital if present
    const startSettlement = engine.state.settlements[0];
    if (startSettlement) {
      const startTile = engine.state.tiles[startSettlement.tileId];
      if (startTile) {
        scene.flyTo(startTile.center, 18.5);
      }
    }

    syncMusicContext();

    return () => {
      engine.onSoundCue = undefined;
      engine.onCardSacrificed = undefined;
      engine.onCardBlessed = undefined;
      engine.onArtifactFound = undefined;
      scene.dispose();
      sceneRef.current = null;
      music.dispose();
      musicRef.current = null;
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [bumpUi, showToast, syncMusicContext]);

  // Apply settings changes live & persist to localStorage
  useEffect(() => {
    saveSettings(settings);
    const music = musicRef.current;
    if (music) {
      music.setVolume(settings.musicVolume);
      music.setMuted(!settings.musicEnabled);
      setMusicMuted(!settings.musicEnabled);
      if (settings.musicEnabled && music.isPlaying()) {
        setMusicPlaying(true);
      }
    }
    sceneRef.current?.applyVisualSettings({
      showClouds: settings.showClouds,
      showAtmosphere: settings.showAtmosphere,
      enableBloom: settings.enableBloom,
      cameraSensitivity: settings.cameraSensitivity,
    });
    engineRef.current?.setPeacefulGalaxy(settings.peacefulGalaxy);
    syncMusicContext();
  }, [settings, syncMusicContext]);

  // ~6 Hz UI snapshot poll + music context sync
  useEffect(() => {
    const interval = window.setInterval(() => {
      const engine = engineRef.current;
      if (engine) {
        // Friedliche Galaxie follows the settings (also after loading or creating a world)
        if (engine.state.peacefulGalaxy !== settingsRef.current.peacefulGalaxy) {
          engine.setPeacefulGalaxy(settingsRef.current.peacefulGalaxy);
        }
        // Autosave once at the start of every new game year (silent unless it fails)
        const year = engine.state.year;
        if (year < lastAutosaveYearRef.current) {
          lastAutosaveYearRef.current = year; // new or older world loaded
        } else if (year > lastAutosaveYearRef.current) {
          lastAutosaveYearRef.current = year;
          if (engine.state.civilizations.length > 0 && !autosaveBusyRef.current) {
            autosaveBusyRef.current = true;
            writeSave('auto', engine.state, deckRef.current)
              .catch(() => showToast(false, '💾 Automatische Sicherung fehlgeschlagen (Browser-Speicher voll?).'))
              .finally(() => {
                autosaveBusyRef.current = false;
              });
          }
        }
        setFollowCitizenId((prev) => {
          if (prev === null) return null;
          return engine.state.citizens.some((c) => c.id === prev) ? prev : null;
        });
      }
      syncMusicContext();
      bumpUi();
    }, 166);
    return () => window.clearInterval(interval);
  }, [bumpUi, showToast, syncMusicContext]);

  // Smooth auto-pause when an interactive Dilemma Event appears
  const pendingDilemmaId = engineRef.current.state.pendingDilemma?.id ?? null;
  useEffect(() => {
    if (pendingDilemmaId !== null && settingsRef.current.autoPauseOnDraft) {
      setSpeed((curr) => {
        if (curr > 0) speedBeforeDilemmaRef.current = curr;
        return 0;
      });
    }
  }, [pendingDilemmaId]);

  // Clear any pending 2-click overwrite confirmation when switching/canceling active card, power, or artifact
  useEffect(() => {
    pendingOverwriteRef.current = null;
  }, [selectedHandUid, pendingCreationPowerId, pendingDeployArtifactId]);

  // Push reactive state into SceneController
  useEffect(() => {
    if (pendingDeployArtifactId !== null) {
      sceneRef.current?.setActiveAction('deploy_artifact');
      return;
    }
    if (pendingCreationPowerId !== null) {
      const power = CREATION_POWER_BY_ID.get(pendingCreationPowerId);
      sceneRef.current?.setActiveAction(power?.actionId ?? 'inspect');
      return;
    }
    const cardDef = selectedCard ? FATE_CARD_BY_ID.get(selectedCard.defId) : undefined;
    sceneRef.current?.setActiveAction(
      cardDef?.usageMode === 'instant' ? 'inspect' : activeAction,
    );
  }, [activeAction, selectedCard, pendingDeployArtifactId, pendingCreationPowerId]);

  // Glowing 3-ring prayer radius of the civ that sacrificed the selected place-on-globe card
  const selectedCardDef = selectedCard ? FATE_CARD_BY_ID.get(selectedCard.defId) : undefined;
  const prayerHighlightCivId =
    selectedCardDef?.usageMode === 'place_on_globe' ? selectedCard?.offeredByCivId ?? null : null;
  const viewedBodyId = engineRef.current?.state.activeBodyId;
  useEffect(() => {
    sceneRef.current?.setPrayerHighlightCivId(viewedBodyId === 'home' ? prayerHighlightCivId : null);
  }, [prayerHighlightCivId, viewedBodyId]);

  useEffect(() => {
    sceneRef.current?.setOverlayMode(overlayMode);
  }, [overlayMode]);

  useEffect(() => {
    sceneRef.current?.setSpeed(speed);
    if (speed > 0) {
      lastNonZeroSpeedRef.current = speed;
    }
  }, [speed]);

  useEffect(() => {
    sceneRef.current?.setSelectedTarget(selection);
  }, [selection]);

  useEffect(() => {
    sceneRef.current?.setFollowCitizenId(followCitizenId);
  }, [followCitizenId]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        setSpeed((curr) => (curr === 0 ? lastNonZeroSpeedRef.current || 1 : 0));
      } else if (e.key === 'Escape') {
        pendingOverwriteRef.current = null;
        if (viewMode !== 'surface') {
          setViewMode('surface');
        } else if (loadOpen) {
          setLoadOpen(false);
        } else if (welcomeOpen) {
          setWelcomeOpen(false);
        } else if (settingsOpen) {
          setSettingsOpen(false);
        } else if (newWorldOpen) {
          setNewWorldOpen(false);
        } else if (activeDrawer !== null) {
          setActiveDrawer(null);
        } else if (pendingDeployArtifactIdRef.current !== null) {
          setPendingDeployArtifactId(null);
        } else if (pendingCreationPowerIdRef.current !== null) {
          setPendingCreationPowerId(null);
        } else if (selectedHandUidRef.current !== null) {
          setSelectedHandUid(null);
        } else {
          setSelection(null);
          setFollowCitizenId(null);
        }
      } else if (e.key === '0') {
        setSpeed(0);
      } else if (e.key === '1') {
        setSpeed(1);
      } else if (e.key === '2') {
        setSpeed(2);
      } else if (e.key === '3') {
        setSpeed(5);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDrawer, loadOpen, newWorldOpen, settingsOpen, viewMode, welcomeOpen]);

  // Handlers
  const handleSelect = useCallback((target: SelectionTarget) => {
    setSelection(target);
    if (target?.kind !== 'citizen') {
      setFollowCitizenId(null);
    }
  }, []);

  const handleFlyTo = useCallback((pos: Vec3, targetDistance?: number) => {
    setFollowCitizenId(null);
    sceneRef.current?.flyTo(pos, targetDistance);
  }, []);

  /** Home-planet targets (ticker, civs, favorites, museum, dilemmas) switch the view back home first. */
  const ensureHomeView = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || engine.state.activeBodyId === 'home') return;
    if (engine.setActiveBody('home').ok) {
      setSelectedHandUid(null);
      sceneRef.current?.switchBody();
      bumpUi();
    }
  }, [bumpUi]);

  const handleHomeFlyTo = useCallback(
    (pos: Vec3, targetDistance?: number) => {
      ensureHomeView();
      handleFlyTo(pos, targetDistance);
    },
    [ensureHomeView, handleFlyTo],
  );

  const handleHomeSelect = useCallback(
    (target: SelectionTarget) => {
      if (target) ensureHomeView();
      handleSelect(target);
    },
    [ensureHomeView, handleSelect],
  );

  const handleRenamePlanet = useCallback(
    (newName: string) => {
      engineRef.current?.renamePlanet(newName);
      bumpUi();
    },
    [bumpUi],
  );

  const handleSelectBody = useCallback(
    (bodyId: CelestialBodyId) => {
      const engine = engineRef.current;
      if (!engine) return;
      const result = engine.setActiveBody(bodyId);
      if (!result.ok) {
        showToast(false, result.message);
        return;
      }
      setSelection(null);
      setFollowCitizenId(null);
      setSelectedHandUid(null);
      setPendingDeployArtifactId(null);
      setPendingCreationPowerId(null);
      sceneRef.current?.switchBody();
      const body = engine.getActiveBody();
      showToast(
        true,
        body.id === 'home'
          ? '🌍 Zurück auf dem Startplaneten'
          : body.kind === 'moon'
            ? `${body.icon} Du betrachtest jetzt den Mond ${body.name}`
            : `${body.icon} Du betrachtest jetzt ${body.name}`,
      );
      bumpUi();
    },
    [bumpUi, showToast],
  );

  // Phase 6B: 3D system map — toggles the scene view; clicking a discovered body visits its surface
  useEffect(() => {
    sceneRef.current?.setViewMode(viewMode);
  }, [viewMode]);

  const handleToggleSystemMap = useCallback(() => {
    setViewMode((v) => (v === 'system' ? 'surface' : 'system'));
  }, []);

  // Phase 6C: 3D galaxy map — home star opens the system map, neighbor stars visit their primary world
  const handleToggleGalaxyMap = useCallback(() => {
    setViewMode((v) => (v === 'galaxy' ? 'surface' : 'galaxy'));
  }, []);

  useEffect(() => {
    selectSystemFromGalaxyRef.current = (systemId: string) => {
      const engine = engineRef.current;
      const system = engine?.state.starSystems.find((s) => s.id === systemId);
      if (!engine || !system) return;
      if (system.distanceLy === 0) {
        setViewMode('system');
        return;
      }
      const bodyId = system.bodyIds[0];
      if (!bodyId) return;
      setViewMode('surface');
      sceneRef.current?.setViewMode('surface');
      if (engine.state.activeBodyId !== bodyId) handleSelectBody(bodyId);
    };
  }, [handleSelectBody]);

  const handleXenoDiplomacy = useCallback(
    (civId: number, alienId: number, action: XenoDiplomacyAction) => {
      const engine = engineRef.current;
      if (!engine) return;
      const result = engine.performXenoDiplomacy(civId, alienId, action);
      showToast(result.ok, result.message);
      bumpUi();
    },
    [bumpUi, showToast],
  );

  useEffect(() => {
    selectBodyFromMapRef.current = (bodyId: CelestialBodyId) => {
      setViewMode('surface');
      sceneRef.current?.setViewMode('surface');
      if (engineRef.current?.state.activeBodyId !== bodyId) handleSelectBody(bodyId);
    };
  }, [handleSelectBody]);

  const handleRenameTarget = useCallback(
    (target: SelectionTarget, newName: string) => {
      engineRef.current?.renameTarget(target, newName);
      bumpUi();
    },
    [bumpUi],
  );

  const handleToggleFollow = useCallback((citizenId: number) => {
    setFollowCitizenId((prev) => (prev === citizenId ? null : citizenId));
  }, []);

  const handleToggleFavorite = useCallback(
    (citizenId: number) => {
      engineRef.current?.toggleFavorite(citizenId);
      bumpUi();
    },
    [bumpUi],
  );

  const handlePokeCitizen = useCallback(
    (citizenId: number) => {
      engineRef.current?.pokeCitizen(citizenId);
      bumpUi();
    },
    [bumpUi],
  );

  const handleCycleCiv = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const civs = engine.state.civilizations;
    if (civs.length === 0) return;
    const civ = civs[civCycleIdxRef.current % civs.length];
    civCycleIdxRef.current = (civCycleIdxRef.current + 1) % civs.length;
    ensureHomeView();
    setFollowCitizenId(null);
    setSelection({ kind: 'civ', id: civ.id });
    const cap = engine.state.settlements.find((s) => s.civId === civ.id);
    if (cap) {
      const capTile = engine.state.tiles[cap.tileId];
      if (capTile) {
        sceneRef.current?.flyTo(capTile.center, 16.5);
      }
    }
  }, [ensureHomeView]);

  /** "🧭 Zum Volk": flies directly to the requesting settlement (or donor civ's capital) while keeping the card selected. */
  const handleFlyToCiv = useCallback(
    (civId: number, settlementId?: number) => {
      const engine = engineRef.current;
      if (!engine) return;
      setViewMode('surface');
      if (engine.state.activeBodyId !== 'home' && engine.setActiveBody('home').ok) {
        sceneRef.current?.switchBody();
      }
      const targetSettlement =
        (settlementId !== undefined
          ? engine.state.settlements.find((s) => s.id === settlementId)
          : undefined) ?? engine.state.settlements.find((s) => s.civId === civId);
      if (!targetSettlement) {
        showToast(false, 'Dieses Volk hat keine Siedlung mehr.');
        return;
      }
      setFollowCitizenId(null);
      sceneRef.current?.flyTo(
        engine.state.tiles[targetSettlement.tileId].center,
        getPlanetRadius(engine.state.planetSize) + 6.5,
      );
      bumpUi();
    },
    [bumpUi, showToast],
  );

  /** Famine alert: jumps to the citizen in the most critical survival distress. */
  const handleFocusCriticalCitizen = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const critical = engine.state.citizens
      .filter(isCriticalSurvivalCitizen)
      .sort((a, b) => a.needs.health - b.needs.health)[0];
    if (!critical) return;
    ensureHomeView();
    setSelection({ kind: 'citizen', id: critical.id });
    setFollowCitizenId(critical.id);
    sceneRef.current?.flyTo(critical.pos, 14.5);
  }, [ensureHomeView]);

  const handleToggleDrawer = useCallback((drawer: Exclude<ActiveDrawer, null>) => {
    if (drawer === 'decrees') {
      setDecreeInitialCivId(null);
    }
    setActiveDrawer((curr) => (curr === drawer ? null : drawer));
  }, []);

  const handleOpenDecreesForCiv = useCallback((civId: number | null = null) => {
    setDecreeInitialCivId(civId);
    setActiveDrawer('decrees');
  }, []);

  /** "🌕 Zur Kolonie fliegen": switch to the colony's body and fly the camera straight to its tile. */
  const handleFlyToColony = useCallback(
    (colony: OffworldColony) => {
      const engine = engineRef.current;
      if (!engine) return;
      setActiveDrawer(null);
      setFollowCitizenId(null);
      if (engine.state.activeBodyId !== colony.bodyId) {
        const result = engine.setActiveBody(colony.bodyId);
        if (!result.ok) {
          showToast(false, result.message);
          return;
        }
        setSelectedHandUid(null);
        sceneRef.current?.switchBody(colony.tileId);
      } else {
        const tile = engine.getActiveTiles()[colony.tileId];
        if (tile) sceneRef.current?.flyTo(tile.center, 16);
      }
      setSelection({ kind: 'tile', id: colony.tileId });
      showToast(true, `🌕 Anflug auf ${colony.name}`);
      bumpUi();
    },
    [bumpUi, showToast],
  );

  const handleCaptureSnapshot = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.captureSnapshot(`Zeitkapsel von Jahr ${engine.state.year} auf ${engine.state.planetName}`);
    showToast(true, `📸 Zeitkapsel für Jahr ${engine.state.year} im Museum gesichert!`);
    bumpUi();
  }, [bumpUi, showToast]);

  const applyLoadedSave = useCallback(
    (loaded: { world: WorldState; deck: CardDeckState }, sourceLabel: string) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.loadState(loaded.world);
      deckRngRef.current = new SeededRng(loaded.world.seed ^ 0x4f726269);
      setDeck(loaded.deck);
      setSelectedHandUid(null);
      setPendingDeployArtifactId(null);
      setPendingCreationPowerId(null);
      setActiveDrawer(null);
      setSettingsOpen(false);
      setNewWorldOpen(false);
      setLoadOpen(false);
      setWelcomeOpen(false);
      // Next autosave only at the next new year — loading an older save must not overwrite its Auto slot at once
      lastAutosaveYearRef.current = loaded.world.year;
      speedBeforeDilemmaRef.current = null;
      setSelection(null);
      setFollowCitizenId(null);
      setSpeed(0);
      civCycleIdxRef.current = 0;
      sceneRef.current?.rebuildPlanet();
      syncMusicContext();
      showToast(
        true,
        `${sourceLabel}: „${engine.state.planetName}“ (Jahr ${engine.state.year}) geladen — pausiert.`,
      );
      bumpUi();
    },
    [bumpUi, showToast, syncMusicContext],
  );

  const handleSaveLocal = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    writeSave('manual', engine.state, deckRef.current)
      .then((meta) => showToast(true, `💾 „${meta.name}“ (Jahr ${meta.year}) gespeichert!`))
      .catch(() => showToast(false, '💾 Speichern fehlgeschlagen (Browser-Speicher voll?).'));
  }, [showToast]);

  const handleLoadSlot = useCallback(
    (slotName: string) => {
      readSave(slotName)
        .then((loaded) => applyLoadedSave(loaded, `📂 ${slotName}`))
        .catch((err: unknown) => showToast(false, err instanceof Error ? err.message : 'Laden fehlgeschlagen.'));
    },
    [applyLoadedSave, showToast],
  );

  const handleExportSave = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const json = serializeSaveFile(engine.state, deckRef.current);
    const slug =
      engine.state.planetName
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'orbis';
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${slug}_jahr_${engine.state.year}.orbis.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    showToast(true, `⬇️ Spielstand als ${anchor.download} exportiert.`);
  }, [showToast]);

  const handleImportFile = useCallback(
    (file: File) => {
      file
        .text()
        .then((raw) => applyLoadedSave(deserializeSaveFile(raw), '⬆️ Import'))
        .catch((err: unknown) =>
          showToast(
            false,
            err instanceof SyntaxError
              ? 'Die Datei ist kein gültiges JSON.'
              : err instanceof Error
                ? err.message
                : 'Speicherdatei konnte nicht gelesen werden.',
          ),
        );
    },
    [applyLoadedSave, showToast],
  );

  const handleTrackArtifact = useCallback((artifact: WorldArtifact) => {
    setActiveDrawer(null);
    ensureHomeView();
    if (artifact.holderKind === 'citizen' && artifact.holderCitizenId !== null) {
      setSelection({ kind: 'citizen', id: artifact.holderCitizenId });
      setFollowCitizenId(artifact.holderCitizenId);
      sceneRef.current?.flyTo(artifact.pos, 14.5);
    } else if (artifact.holderKind === 'settlement' && artifact.holderSettlementId !== null) {
      setSelection({ kind: 'settlement', id: artifact.holderSettlementId });
      setFollowCitizenId(null);
      sceneRef.current?.flyTo(artifact.pos, 15.5);
    } else {
      setSelection({ kind: 'tile', id: artifact.tileId });
      setFollowCitizenId(null);
      sceneRef.current?.flyTo(artifact.pos, 14.5);
    }
  }, [ensureHomeView]);

  const handleStartDeployArtifact = useCallback(
    (artifactId: ArtifactId) => {
      const engine = engineRef.current;
      if (!engine) return;
      const check = engine.canDeployArtifact(artifactId);
      if (!check.ok) {
        showToast(false, check.reason ?? 'Artefakt kann nicht eingesetzt werden.');
        return;
      }
      ensureHomeView();
      setActiveDrawer(null);
      setSelectedHandUid(null);
      setPendingCreationPowerId(null);
      setPendingDeployArtifactId(artifactId);
      bumpUi();
    },
    [bumpUi, ensureHomeView, showToast],
  );

  const handleStartPlacePower = useCallback(
    (powerId: string) => {
      const engine = engineRef.current;
      if (!engine) return;
      const power = CREATION_POWER_BY_ID.get(powerId);
      if (!power) return;
      const maxCivEpoch =
        engine.state.civilizations.length > 0
          ? Math.max(...engine.state.civilizations.map((c) => c.epoch))
          : 1;
      if (maxCivEpoch < power.minEpoch) {
        showToast(false, `${power.icon} ${power.label} wird erst ab Epoche ${power.minEpoch} freigeschaltet.`);
        return;
      }
      const cooldown = getCreationPowerCooldownRemaining(power, engine.state);
      if (cooldown > 0) {
        showToast(false, `${power.icon} ${power.label} lädt noch auf (bereit in ${cooldown} J.).`);
        return;
      }
      const cost = getCreationPowerCost(power, engine.state);
      if (engine.state.worldPoints < cost) {
        showToast(false, `Nicht genug Weltpunkte (${cost} ⚡ benötigt).`);
        return;
      }
      if ((power.targetScope ?? 'home') === 'home') {
        ensureHomeView();
      }
      setActiveDrawer(null);
      pendingOverwriteRef.current = null;
      setSelectedHandUid(null);
      setPendingDeployArtifactId(null);
      setPendingCreationPowerId(power.id);
      bumpUi();
    },
    [bumpUi, ensureHomeView, showToast],
  );

  const handleTriggerInstantPower = useCallback(
    (powerId: string) => {
      const engine = engineRef.current;
      if (!engine) return;
      const res = engine.executeCreationPower(powerId, 0);
      showToast(res.ok, res.message);
      bumpUi();
    },
    [bumpUi, showToast],
  );

  const handleSellArtifact = useCallback(
    (artifactId: ArtifactId) => {
      const engine = engineRef.current;
      if (!engine) return;
      const res = engine.sellArtifact(artifactId);
      showToast(res.ok, res.message);
      bumpUi();
    },
    [bumpUi, showToast],
  );

  const handleResolveDilemma = useCallback(
    (choiceId: string) => {
      const engine = engineRef.current;
      if (!engine) return;
      const result = engine.resolveDilemma(choiceId);
      showToast(result.ok, result.message);
      if (speedBeforeDilemmaRef.current !== null) {
        const restore = speedBeforeDilemmaRef.current;
        speedBeforeDilemmaRef.current = null;
        setSpeed(restore);
      }
      bumpUi();
    },
    [bumpUi, showToast],
  );

  const handleTriggerInstantCard = useCallback(
    (handUid: string) => {
      const engine = engineRef.current;
      if (!engine) return;
      const handCard = deckRef.current.hand.find((h) => h.uid === handUid);
      if (!handCard) return;
      const def = FATE_CARD_BY_ID.get(handCard.defId);
      if (!def || def.usageMode !== 'instant') return;

      const costOverride = getEffectiveCardCost(handCard);
      const result = engine.performAction(def.actionId, 0, costOverride, handCard.offeredByCivId);
      showToast(result.ok, result.message);
      if (result.ok) {
        const nextDeck = consumeHandCard(deckRef.current, handUid);
        if (!nextDeck.hand.some((h) => h.uid === handUid)) {
          setSelectedHandUid((curr) => (curr === handUid ? null : curr));
        }
        deckRef.current = nextDeck;
        setDeck(nextDeck);
      }
      bumpUi();
    },
    [bumpUi, showToast],
  );

  const handleUpgradeDeposit = useCallback(
    (tileId: number, handUid: string, cardsNeeded: number) => {
      const engine = engineRef.current;
      if (!engine) return;
      const handCard = deckRef.current.hand.find((h) => h.uid === handUid);
      if (!handCard) return;
      const stackCount = getCardCount(handCard);
      const def = FATE_CARD_BY_ID.get(handCard.defId);
      if (stackCount < cardsNeeded) {
        showToast(
          false,
          `Es werden ${cardsNeeded}× ${def?.icon ?? ''} ${def?.label ?? 'Karte'} im Stapel benötigt (aktuell ${stackCount}/${cardsNeeded}).`,
        );
        return;
      }
      const costOverride = getEffectiveCardCost(handCard);
      const result = engine.upgradeDepositRarity(tileId, handCard.defId, handCard.offeredByCivId, costOverride);
      showToast(result.ok, result.message);
      if (result.ok) {
        const nextDeck = consumeHandCard(deckRef.current, handUid, cardsNeeded);
        deckRef.current = nextDeck;
        setDeck(nextDeck);
        if (!nextDeck.hand.some((h) => h.uid === handUid)) {
          setSelectedHandUid((curr) => (curr === handUid ? null : curr));
        }
      }
      bumpUi();
    },
    [bumpUi, showToast],
  );

  const handleRecycleCard = useCallback(
    (handUid: string) => {
      const engine = engineRef.current;
      if (!engine) return;
      const handCard = deckRef.current.hand.find((h) => h.uid === handUid);
      const { deck: nextDeck, ok } = recycleHandCard(deckRef.current, handUid);
      if (!ok || !handCard) return;
      engine.state.worldPoints += RECYCLE_CARD_POINTS;
      if (!nextDeck.hand.some((h) => h.uid === handUid)) {
        setSelectedHandUid((curr) => (curr === handUid ? null : curr));
      }
      deckRef.current = nextDeck;
      setDeck(nextDeck);
      const def = FATE_CARD_BY_ID.get(handCard.defId);
      if (handCard.offeredByCivId !== undefined) {
        engine.notifySacrificedCardRecycled(handCard.offeredByCivId, def?.label ?? 'Karte');
      }
      showToast(true, `🔥 ${def ? `${def.icon} „${def.label}“` : 'Karte'} aufgelöst: +${RECYCLE_CARD_POINTS} ⚡`);
      bumpUi();
    },
    [bumpUi, showToast],
  );

  const handleJumpToFavorite = useCallback(
    (citizen: Citizen) => {
      ensureHomeView();
      setSelection({ kind: 'citizen', id: citizen.id });
      setFollowCitizenId(citizen.id);
      sceneRef.current?.flyTo(citizen.pos, 14.5);
    },
    [ensureHomeView],
  );

  const handleToggleMusic = useCallback(() => {
    const music = musicRef.current;
    if (!music) return;
    if (!music.isPlaying()) {
      music.setMuted(false);
      music.start();
      setSettings((s) => ({ ...s, musicEnabled: true }));
    } else {
      const nextMuted = !music.isMuted();
      music.setMuted(nextMuted);
      setSettings((s) => ({ ...s, musicEnabled: !nextMuted }));
    }
    setMusicPlaying(music.isPlaying());
    setMusicMuted(music.isMuted());
    setMusicTrackLabel(music.getCurrentTrackLabel());
  }, []);

  const handleSkipMotif = useCallback(() => {
    const music = musicRef.current;
    if (!music) return;
    if (!music.isPlaying()) {
      music.setMuted(false);
      music.start();
      setSettings((s) => ({ ...s, musicEnabled: true }));
    }
    music.nextMotif();
    setMusicPlaying(music.isPlaying());
    setMusicMuted(music.isMuted());
    setMusicTrackLabel(music.getCurrentTrackLabel());
  }, []);

  const handleSetMusicVolume = useCallback((vol: number) => {
    setSettings((s) => ({ ...s, musicVolume: vol }));
  }, []);

  const handleCreateNewWorld = useCallback(
    (opts: {
      planetName: string;
      seed: number;
      planetType: PlanetType;
      planetSize?: PlanetSize;
      activeLegacy?: LegacyBonusId | null;
    }) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.resetWorld({
        planetName: opts.planetName,
        seed: opts.seed,
        planetType: opts.planetType,
        planetSize: opts.planetSize ?? 'normal',
        activeLegacy: opts.activeLegacy ?? null,
      });
      deckRngRef.current = new SeededRng(engine.state.seed ^ 0x4f726269);
      setDeck(createInitialDeck(deckRngRef.current));
      setSelectedHandUid(null);
      setPendingDeployArtifactId(null);
      setPendingCreationPowerId(null);
      setActiveDrawer(null);
      speedBeforeDilemmaRef.current = null;
      setSelection(null);
      setFollowCitizenId(null);
      setSpeed(0);
      setNewWorldOpen(false);
      civCycleIdxRef.current = 0;
      sceneRef.current?.rebuildPlanet();

      const cap = engine.state.settlements[0];
      if (cap) {
        const capTile = engine.state.tiles[cap.tileId];
        if (capTile) {
          sceneRef.current?.flyTo(
            capTile.center,
            18.5 + (getPlanetRadius(engine.state.planetSize) - PLANET_RADIUS),
          );
        }
      }
      showToast(true, `Der Planet ${engine.state.planetName} wurde erschaffen!`);
      syncMusicContext();
      bumpUi();
    },
    [bumpUi, showToast, syncMusicContext],
  );

  const engine = engineRef.current;
  const world = engine.state;
  const maxEpoch =
    engine.state.civilizations.length > 0
      ? Math.max(...engine.state.civilizations.map((c) => c.epoch))
      : 1;
  const favorites = world.citizens.filter((c) => c.isFavorite);
  const activeMissionCount = world.missions.filter((m) => m.status === 'en_route').length;
  const spaceProgramVisible =
    maxEpoch >= 5 ||
    world.missions.length > 0 ||
    world.colonies.length > 0 ||
    world.settlements.some((s) => s.buildings.includes('spaceport'));
  const contactedAlienCount = world.alienPowers.filter((a) => a.contactedByCivIds.length > 0).length;
  const galaxyAvailable = maxEpoch >= 7 || world.starSystems.some((s) => s.distanceLy > 0 && s.discovered);
  const xenoVisible =
    maxEpoch >= 7 || contactedAlienCount > 0 || world.xenoSites.some((x) => x.recoveredByCivIds.length > 0);
  const heldCardCount = world.civilizations.reduce((sum, c) => sum + c.heldCardIds.length, 0);
  const criticalSurvivalCount = world.citizens.filter(isCriticalSurvivalCitizen).length;
  const pendingDilemma = world.pendingDilemma;
  const dilemmaCiv =
    pendingDilemma?.civId !== null && pendingDilemma?.civId !== undefined
      ? world.civilizations.find((c) => c.id === pendingDilemma.civId) ?? null
      : null;
  const dilemmaOtherCiv =
    pendingDilemma?.otherCivId !== null && pendingDilemma?.otherCivId !== undefined
      ? world.civilizations.find((c) => c.id === pendingDilemma.otherCivId) ?? null
      : null;

  const pendingArtifactMeta = pendingDeployArtifactId
    ? ARTIFACT_BY_ID.get(pendingDeployArtifactId) ?? null
    : null;
  const pendingCreationPower = pendingCreationPowerId
    ? CREATION_POWER_BY_ID.get(pendingCreationPowerId) ?? null
    : null;
  const pendingCreationPowerCost = pendingCreationPower
    ? getCreationPowerCost(pendingCreationPower, world)
    : 0;
  const topBannerVisible =
    world.activeBodyId !== 'home' || pendingArtifactMeta !== null || pendingCreationPower !== null;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0b0f14] text-[#eef4fa]">
      {/* Full-viewport 3D Planet Canvas */}
      <div ref={canvasHostRef} className="h-full w-full" />

      {/* Top HUD */}
      <TopHud
        planetName={world.planetName}
        planetType={world.planetType}
        worldPoints={world.worldPoints}
        pointsPerYear={world.pointsPerYear}
        year={world.year}
        seasonNorth={world.seasonNorth}
        population={world.citizens.length}
        civCount={world.civilizations.length}
        heldCardCount={heldCardCount}
        globalCo2={world.globalCo2}
        globalTempDelta={world.globalTempDelta}
        satelliteCount={world.satellites.length}
        activeDroughtYears={world.activeDroughtYears}
        activeStormYears={world.activeStormYears}
        activeGoldenAgeYears={world.activeGoldenAgeYears}
        activePlagueYears={world.activePlagueYears}
        criticalSurvivalCount={criticalSurvivalCount}
        onFocusCriticalCitizen={handleFocusCriticalCitizen}
        speed={speed}
        overlayMode={overlayMode}
        musicPlaying={musicPlaying}
        musicMuted={musicMuted}
        musicVolume={settings.musicVolume}
        musicTrackLabel={musicTrackLabel}
        onRenamePlanet={handleRenamePlanet}
        onCycleCiv={handleCycleCiv}
        onSetSpeed={setSpeed}
        onSetOverlayMode={setOverlayMode}
        onToggleMusic={handleToggleMusic}
        onSkipMotif={handleSkipMotif}
        onSetMusicVolume={handleSetMusicVolume}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenHelp={() => {
          setWelcomeFromHelp(true);
          setWelcomeOpen(true);
        }}
        onOpenNewWorld={() => setNewWorldOpen(true)}
        onSaveWorld={handleSaveLocal}
        onLoadWorld={() => setLoadOpen(true)}
        onExportWorld={handleExportSave}
        onImportWorld={() => importInputRef.current?.click()}
        celestialBodies={world.celestialBodies}
        activeBodyId={world.activeBodyId}
        onSelectBody={handleSelectBody}
        viewMode={viewMode}
        onToggleSystemMap={handleToggleSystemMap}
        galaxyAvailable={galaxyAvailable}
        onToggleGalaxyMap={handleToggleGalaxyMap}
      />

      {/* Off-world view banner: the home simulation keeps running in the background */}
      {viewMode === 'system' && (
        <div className="obs-panel-strong pointer-events-auto fixed top-[3.75rem] left-1/2 z-30 flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-2.5 rounded-full border-[#67d4f1]/45 py-1 pl-3.5 pr-1 text-xs text-[#eef4fa]">
          <span className="truncate">
            🪐 <strong className="font-display font-semibold text-[#67d4f1]">Systemkarte</strong>{' '}
            <span className="text-[#93a4b8]">— entdeckte Welt anklicken zum Besuchen · ESC für Planetenansicht</span>
          </span>
          <button
            type="button"
            onClick={() => setViewMode('surface')}
            className="shrink-0 rounded-full border border-[#67d4f1]/50 bg-[#67d4f1]/15 px-2.5 py-0.5 text-xs font-semibold text-[#67d4f1] transition hover:bg-[#67d4f1]/25 cursor-pointer"
          >
            Zur Planetenansicht
          </button>
        </div>
      )}

      {viewMode === 'galaxy' && (
        <div className="obs-panel-strong pointer-events-auto fixed top-[3.75rem] left-1/2 z-30 flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-2.5 rounded-full border-[#67d4f1]/45 py-1 pl-3.5 pr-1 text-xs text-[#eef4fa]">
          <span className="truncate">
            🌌 <strong className="font-display font-semibold text-[#67d4f1]">Galaxie</strong>{' '}
            <span className="text-[#93a4b8]">— entdeckten Stern anklicken zum Besuchen · ESC für Planetenansicht</span>
          </span>
          <button
            type="button"
            onClick={() => setViewMode('surface')}
            className="shrink-0 rounded-full border border-[#67d4f1]/50 bg-[#67d4f1]/15 px-2.5 py-0.5 text-xs font-semibold text-[#67d4f1] transition hover:bg-[#67d4f1]/25 cursor-pointer"
          >
            Zur Planetenansicht
          </button>
        </div>
      )}

      {viewMode === 'surface' && world.activeBodyId !== 'home' && (
        <div className="obs-panel-strong pointer-events-auto fixed top-[3.75rem] left-1/2 z-30 flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-2.5 rounded-full border-[#67d4f1]/45 py-1 pl-3.5 pr-1 text-xs text-[#eef4fa]">
          <span className="truncate">
            {engine.getActiveBody().icon} Ansicht:{' '}
            <strong className="font-display font-semibold text-[#67d4f1]">
              {engine.getActiveBody().name}
            </strong>{' '}
            <span className="text-[#93a4b8]">— Startplanet läuft im Hintergrund weiter</span>
          </span>
          <button
            type="button"
            onClick={() => handleSelectBody('home')}
            className="shrink-0 rounded-full border border-[#34d399]/50 bg-[#34d399]/15 px-2.5 py-0.5 text-xs font-semibold text-[#34d399] transition hover:bg-[#34d399]/25 cursor-pointer"
          >
            🌍 Zurück zum Startplaneten
          </button>
        </div>
      )}

      {/* Artifact Vault Placement Banner */}
      {pendingArtifactMeta && (
        <div
          className={`obs-panel-strong pointer-events-auto fixed ${
            world.activeBodyId !== 'home' ? 'top-[6.25rem]' : 'top-[3.75rem]'
          } left-1/2 z-30 flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-2.5 rounded-full border-[#f5b942]/65 py-1.5 pl-4 pr-1.5 text-xs text-[#eef4fa]`}
        >
          <span className="truncate">
            ✨ Platziere{' '}
            <strong className="font-display font-semibold text-[#f5b942]">
              {pendingArtifactMeta.icon} {pendingArtifactMeta.label}
            </strong>{' '}
            <span className="font-display tabular-nums text-[#f5b942]">
              (−{pendingArtifactMeta.cost} ⚡)
            </span>{' '}
            auf einer freien Landkachel{' '}
            <span className="text-[#93a4b8]">(ESC = Abbruch)</span>
          </span>
          <button
            type="button"
            onClick={() => setPendingDeployArtifactId(null)}
            className="shrink-0 rounded-full border border-[#2a384a] bg-[#1a2330] px-2.5 py-0.5 text-xs font-semibold text-[#eef4fa] transition hover:border-[#f87171]/60 hover:text-[#f87171] cursor-pointer"
          >
            Abbrechen
          </button>
        </div>
      )}

      {/* World-Spirit Creation Power Placement Banner */}
      {pendingCreationPower && (
        <div
          className={`obs-panel-strong pointer-events-auto fixed ${
            world.activeBodyId !== 'home' || pendingArtifactMeta !== null
              ? 'top-[6.25rem]'
              : 'top-[3.75rem]'
          } left-1/2 z-30 flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-2.5 rounded-full border-[#67d4f1]/65 py-1.5 pl-4 pr-1.5 text-xs text-[#eef4fa]`}
        >
          <span className="truncate">
            ✨ Schöpfung: Platziere{' '}
            <strong className="font-display font-semibold text-[#67d4f1]">
              {pendingCreationPower.icon} {pendingCreationPower.label}
            </strong>{' '}
            <span className="font-display tabular-nums text-[#f5b942]">
              (−{pendingCreationPowerCost} ⚡)
            </span>{' '}
            auf der Planetenkugel{' '}
            <span className="text-[#93a4b8]">(ESC = Abbruch)</span>
          </span>
          <button
            type="button"
            onClick={() => setPendingCreationPowerId(null)}
            className="shrink-0 rounded-full border border-[#2a384a] bg-[#1a2330] px-2.5 py-0.5 text-xs font-semibold text-[#eef4fa] transition hover:border-[#f87171]/60 hover:text-[#f87171] cursor-pointer"
          >
            Abbrechen
          </button>
        </div>
      )}

      {/* Action Feedback Toast */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className={`obs-panel-strong pointer-events-none fixed ${
            topBannerVisible ? 'top-[6.25rem]' : 'top-[3.75rem]'
          } left-1/2 z-40 max-w-[calc(100vw-24px)] -translate-x-1/2 rounded-full px-4 py-1.5 text-xs font-semibold ${
            toast.ok
              ? 'border-[#34d399]/50 text-[#34d399]'
              : 'border-[#f87171]/55 text-[#f87171]'
          }`}
        >
          {toast.message}
        </div>
      )}

      {/* Right Inspector Panel (only visible when selection !== null) */}
      <InspectorPanel
        engine={engine}
        selection={selection}
        followCitizenId={followCitizenId}
        onClose={() => {
          setSelection(null);
          setFollowCitizenId(null);
        }}
        onSelect={handleSelect}
        onRename={handleRenameTarget}
        onToggleFollow={handleToggleFollow}
        onToggleFavorite={handleToggleFavorite}
        onPokeCitizen={handlePokeCitizen}
        onFlyTo={handleFlyTo}
        onOpenDecrees={(civId) => handleOpenDecreesForCiv(civId ?? null)}
        hand={deck.hand}
        onUpgradeDeposit={handleUpgradeDeposit}
      />

      {/* Bottom-Left Live Ticker & Favorite Dynasties */}
      {settings.showTicker && (
        <LiveTicker
          events={world.ticker}
          favorites={favorites}
          onFlyTo={handleHomeFlyTo}
          onSelect={handleHomeSelect}
          onJumpToFavorite={handleJumpToFavorite}
        />
      )}

      {/* Bottom-Center Central Player Action & Fate Card Dock */}
      <ActionToolbar
        hand={deck.hand}
        maxHandSize={deck.maxHandSize}
        selectedHandUid={selectedHandUid}
        activeDrawer={activeDrawer}
        worldPoints={world.worldPoints}
        heldCardCount={heldCardCount}
        activeDecreeCount={world.activeDecrees.length}
        maxDecreeSlots={world.maxDecreeSlots}
        activeDecreeChips={world.activeDecrees.map((d) => {
          const meta = DECREE_BY_ID.get(d.id);
          const civ = d.civId !== null ? world.civilizations.find((c) => c.id === d.civId) : null;
          return {
            key: `${d.id}-${d.civId ?? 'global'}`,
            icon: meta?.icon ?? '📜',
            label: meta?.label ?? d.id,
            scopeLabel: civ ? civ.name : 'Weltweit',
            upkeep: getDecreeUpkeepPerYear(d),
          };
        })}
        artifactCount={world.artifacts.length}
        artifactVaultCount={world.discoveredArtifactIds.length}
        museumCount={world.historySnapshots.length}
        spaceProgramVisible={spaceProgramVisible}
        activeMissionCount={activeMissionCount}
        xenoVisible={xenoVisible}
        contactedAlienCount={contactedAlienCount}
        onOpenXeno={() => handleToggleDrawer('xeno')}
        onSelectCard={(uid) => {
          pendingOverwriteRef.current = null;
          setPendingDeployArtifactId(null);
          setPendingCreationPowerId(null);
          setSelectedHandUid(uid);
          if (uid === null) {
            setActiveDrawer(null);
          }
        }}
        onTriggerInstantCard={handleTriggerInstantCard}
        onRecycleCard={handleRecycleCard}
        onOpenCreation={() => handleToggleDrawer('creation')}
        onOpenDecrees={() => handleToggleDrawer('decrees')}
        onOpenArtifacts={() => handleToggleDrawer('artifacts')}
        onOpenMuseum={() => handleToggleDrawer('museum')}
        onOpenCivOverview={() => handleToggleDrawer('civs')}
        onOpenSpace={() => handleToggleDrawer('space')}
        onFlyToCiv={handleFlyToCiv}
      />

      {/* World-Spirit Creation Powers Shop Drawer */}
      {activeDrawer === 'creation' && (
        <CreationDrawer
          engine={engine}
          onClose={() => setActiveDrawer(null)}
          onStartPlacePower={handleStartPlacePower}
          onTriggerInstantPower={handleTriggerInstantPower}
        />
      )}

      {/* Decrees Drawer */}
      {activeDrawer === 'decrees' && (
        <DecreeDrawer
          engine={engine}
          initialCivId={decreeInitialCivId}
          onClose={() => setActiveDrawer(null)}
          onFeedback={showToast}
          onStateChange={bumpUi}
        />
      )}

      {/* Legendary World Artifacts Drawer */}
      {activeDrawer === 'artifacts' && (
        <ArtifactDrawer
          engine={engine}
          onClose={() => setActiveDrawer(null)}
          onTrackArtifact={handleTrackArtifact}
          onStartDeployArtifact={handleStartDeployArtifact}
          onSellArtifact={handleSellArtifact}
        />
      )}

      {/* Planet Museum Drawer */}
      {activeDrawer === 'museum' && (
        <MuseumDrawer
          world={world}
          onClose={() => setActiveDrawer(null)}
          onCaptureSnapshot={handleCaptureSnapshot}
          onSelect={handleHomeSelect}
          onFlyTo={handleHomeFlyTo}
        />
      )}

      {/* Civilization comparison overview */}
      {activeDrawer === 'civs' && (
        <CivOverviewDrawer
          world={world}
          onClose={() => setActiveDrawer(null)}
          onSelect={handleHomeSelect}
          onFlyTo={handleHomeFlyTo}
        />
      )}

      {/* Phase 6A: Space missions & lunar colonies drawer */}
      {activeDrawer === 'space' && (
        <MissionDrawer world={world} onClose={() => setActiveDrawer(null)} onFlyToColony={handleFlyToColony} />
      )}

      {/* Phase 6C: Xeno-Diplomatie drawer */}
      {activeDrawer === 'xeno' && (
        <XenoDiplomacyDrawer
          world={world}
          onClose={() => setActiveDrawer(null)}
          onDiplomacy={handleXenoDiplomacy}
          onOpenGalaxyMap={
            galaxyAvailable
              ? () => {
                  setActiveDrawer(null);
                  setViewMode('galaxy');
                }
              : undefined
          }
        />
      )}

      {/* Interactive Dilemma Event Modal */}
      {pendingDilemma && (
        <EventModal
          dilemma={pendingDilemma}
          civ={dilemmaCiv}
          otherCiv={dilemmaOtherCiv}
          worldPoints={world.worldPoints}
          onResolve={handleResolveDilemma}
          onFocusTile={(tileId) => {
            const tile = world.tiles[tileId];
            if (tile) handleHomeFlyTo(tile.center, 15.5);
          }}
        />
      )}

      {/* Settings Modal */}
      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onChange={setSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {/* New World Creation Modal */}
      <NewWorldModal
        open={newWorldOpen}
        onClose={() => setNewWorldOpen(false)}
        onCreate={handleCreateNewWorld}
      />

      {/* Welcome & Help Modal */}
      <WelcomeModal
        open={welcomeOpen}
        fromHelp={welcomeFromHelp}
        planetName={world.planetName}
        dontShowAgain={welcomeDismissed}
        onToggleDontShowAgain={(next) => {
          setWelcomeDismissedState(next);
          setWelcomeDismissed(next);
        }}
        onClose={() => setWelcomeOpen(false)}
        onOpenNewWorld={() => setNewWorldOpen(true)}
        onLoadSave={handleLoadSlot}
      />

      {loadOpen && <LoadGameModal onClose={() => setLoadOpen(false)} onLoad={handleLoadSlot} />}

      {/* Hidden file picker for the menu's ".orbis.json importieren" */}
      <input
        ref={importInputRef}
        type="file"
        accept=".json,.orbis.json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) handleImportFile(file);
        }}
      />
    </div>
  );
}

export default App;
