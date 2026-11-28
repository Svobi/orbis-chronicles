import { useEffect, useRef, useState } from 'react';
import { X, Volume2, VolumeX, Sparkles, Sliders, RotateCcw } from 'lucide-react';
import { CardDeckState } from '../sim/cards';
import { deserializeSaveFile, hasLocalSave } from '../sim/saveLoad';
import { WorldState } from '../sim/types';

export interface GameSettings {
  musicEnabled: boolean;
  musicVolume: number; // 0..1
  sfxEnabled: boolean;
  orbitalAudioMix: boolean;
  autoPauseOnDraft: boolean;
  showTicker: boolean;
  showClouds: boolean;
  showAtmosphere: boolean;
  enableBloom: boolean;
  cameraSensitivity: number; // 0.5..2.0
}

export const DEFAULT_SETTINGS: GameSettings = {
  musicEnabled: true,
  musicVolume: 0.45,
  sfxEnabled: true,
  orbitalAudioMix: true,
  autoPauseOnDraft: true,
  showTicker: true,
  showClouds: true,
  showAtmosphere: true,
  enableBloom: true,
  cameraSensitivity: 1.0,
};

const STORAGE_KEY = 'orbis_settings_v1';

export function loadSettings(): GameSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / privacy errors
  }
}

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onClose: () => void;
  onSaveLocal: () => void;
  onLoadLocal: () => void;
  onExportSave: () => void;
  onImportSave: (loaded: { world: WorldState; deck: CardDeckState }) => void;
}

export function SettingsModal({
  settings,
  onChange,
  onClose,
  onSaveLocal,
  onLoadLocal,
  onExportSave,
  onImportSave,
}: SettingsModalProps) {
  const [localSaveAvailable, setLocalSaveAvailable] = useState<boolean>(() => hasLocalSave());
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  const handleImportFile = (file: File) => {
    setImportError(null);
    file
      .text()
      .then((raw) => {
        const loaded = deserializeSaveFile(raw);
        onImportSave(loaded);
      })
      .catch((err: unknown) => {
        setImportError(
          err instanceof SyntaxError
            ? 'Die Datei ist kein gültiges JSON.'
            : err instanceof Error
              ? err.message
              : 'Speicherdatei konnte nicht gelesen werden.',
        );
      });
  };

  const update = <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => {
    const next = { ...settings, [key]: value };
    onChange(next);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#06090e]/70 p-4 backdrop-blur-[3px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        tabIndex={-1}
        className="obs-panel-strong obs-reticle flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-xl text-[#eef4fa] outline-none"
      >
        {/* Header */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[#2a384a] bg-[#121821]/85 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#2a384a] bg-[#1a2330] text-[#67d4f1]">
              <Sliders className="h-4 w-4" />
            </div>
            <h2
              id="settings-modal-title"
              className="font-display text-lg font-semibold tracking-tight text-[#eef4fa]"
            >
              Einstellungen
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Schließen"
            title="Schließen (ESC)"
            className="flex items-center gap-1.5 rounded-lg border border-[#2a384a] bg-[#1a2330]/80 px-2.5 py-1.5 text-xs font-medium text-[#93a4b8] transition hover:border-[#67d4f1]/60 hover:text-[#eef4fa] cursor-pointer"
          >
            <span className="font-display hidden text-xs text-[#93a4b8] sm:inline">ESC</span>
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
          {/* Spielstand sichern & laden */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-[#eef4fa]">
                💾 Spielstand sichern & laden
              </h3>
              <span
                className={`rounded-md border px-2 py-0.5 text-xs font-medium ${
                  localSaveAvailable
                    ? 'border-[#34d399]/45 bg-[#34d399]/12 text-[#34d399]'
                    : 'border-[#2a384a] bg-[#121821] text-[#93a4b8]'
                }`}
              >
                {localSaveAvailable ? 'Lokaler Spielstand vorhanden' : 'Kein lokaler Spielstand'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onSaveLocal();
                  setLocalSaveAvailable(hasLocalSave());
                }}
                className="rounded-xl border border-[#67d4f1]/50 bg-[#67d4f1]/15 px-3 py-2 text-xs font-semibold text-[#eef4fa] transition hover:border-[#67d4f1] hover:bg-[#67d4f1]/25 cursor-pointer"
              >
                💾 Lokal speichern
              </button>
              <button
                type="button"
                disabled={!localSaveAvailable}
                onClick={onLoadLocal}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  localSaveAvailable
                    ? 'border-[#34d399]/50 bg-[#34d399]/15 text-[#eef4fa] hover:border-[#34d399] hover:bg-[#34d399]/25 cursor-pointer'
                    : 'border-[#2a384a] bg-[#121821]/60 text-[#93a4b8]/60 cursor-not-allowed'
                }`}
              >
                📂 Lokal laden
              </button>
              <button
                type="button"
                onClick={onExportSave}
                className="obs-card rounded-xl px-3 py-2 text-xs font-semibold text-[#eef4fa] transition hover:border-[#67d4f1]/55 cursor-pointer"
              >
                ⬇️ Als .orbis.json exportieren
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="obs-card rounded-xl px-3 py-2 text-xs font-semibold text-[#eef4fa] transition hover:border-[#67d4f1]/55 cursor-pointer"
              >
                ⬆️ .orbis.json importieren
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.orbis.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) handleImportFile(file);
              }}
            />
            {importError && (
              <p className="rounded-xl border border-[#f87171]/50 bg-[#f87171]/12 px-3 py-2 text-xs text-[#f87171]">
                Import fehlgeschlagen: {importError}
              </p>
            )}
          </section>

          {/* Audio & MIDI */}
          <section className="space-y-3 border-t border-[#2a384a] pt-4">
            <h3 className="font-display flex items-center gap-2 text-sm font-semibold text-[#eef4fa]">
              {settings.musicEnabled ? (
                <Volume2 className="h-4 w-4 text-[#67d4f1]" />
              ) : (
                <VolumeX className="h-4 w-4 text-[#93a4b8]" />
              )}
              <span>MIDI-Musik & Audio</span>
            </h3>

            <ToggleRow
              label="MIDI-Hintergrundmusik"
              desc="Prozedurale Epochen-Musik im Retro-MIDI-Stil"
              checked={settings.musicEnabled}
              onChange={(v) => update('musicEnabled', v)}
            />

            <div className="obs-card space-y-2 rounded-xl px-3.5 py-3">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-[#eef4fa]">Musik-Lautstärke</span>
                <span className="font-display text-xs font-semibold tabular-nums text-[#67d4f1]">
                  {Math.round(settings.musicVolume * 100)} %
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(settings.musicVolume * 100)}
                onChange={(e) => update('musicVolume', Number(e.target.value) / 100)}
                className="w-full cursor-pointer accent-[#67d4f1]"
              />
            </div>

            <ToggleRow
              label="Sound-Effekte (SFX)"
              desc="Sanfte MIDI-Klänge für Terraforming, Gaben, Geburten & Antippen"
              checked={settings.sfxEnabled}
              onChange={(v) => update('sfxEnabled', v)}
            />

            <ToggleRow
              label="Orbital-Höhen-Mix"
              desc="Weit draußen im All ruhiger & sphärischer, nah am Dorf lebendiger"
              checked={settings.orbitalAudioMix}
              onChange={(v) => update('orbitalAudioMix', v)}
            />
          </section>

          {/* Grafik & Kamera */}
          <section className="space-y-3 border-t border-[#2a384a] pt-4">
            <h3 className="font-display flex items-center gap-2 text-sm font-semibold text-[#eef4fa]">
              <Sparkles className="h-4 w-4 text-[#67d4f1]" />
              <span>3D-Kugel & Kamera</span>
            </h3>

            <ToggleRow
              label="Wetterwolken anzeigen"
              desc="Ziehende Wolken & Regenzellen über der Planetenkugel"
              checked={settings.showClouds}
              onChange={(v) => update('showClouds', v)}
            />

            <ToggleRow
              label="Atmosphären-Glühen"
              desc="Weicher blauer Schimmer rund um den Planetenhorizont"
              checked={settings.showAtmosphere}
              onChange={(v) => update('showAtmosphere', v)}
            />

            <ToggleRow
              label="Leucht-Effekte (HDR Bloom)"
              desc="Sanftes Glühen auf Lagerfeuern, Artefakten, Kristallen & Raumschiff-Kernen"
              checked={settings.enableBloom}
              onChange={(v) => update('enableBloom', v)}
            />

            <div className="obs-card space-y-2 rounded-xl px-3.5 py-3">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-[#eef4fa]">Kamera-Empfindlichkeit</span>
                <span className="font-display text-xs font-semibold tabular-nums text-[#67d4f1]">
                  {settings.cameraSensitivity.toFixed(1)}×
                </span>
              </div>
              <input
                type="range"
                min={2}
                max={25}
                value={Math.round(settings.cameraSensitivity * 10)}
                onChange={(e) => update('cameraSensitivity', Number(e.target.value) / 10)}
                className="w-full cursor-pointer accent-[#67d4f1]"
              />
            </div>
          </section>

          {/* Simulation & UI */}
          <section className="space-y-3 border-t border-[#2a384a] pt-4">
            <h3 className="font-display text-sm font-semibold text-[#eef4fa]">
              Simulation & Oberfläche
            </h3>

            <ToggleRow
              label="Auto-Pause bei Dilemma-Ereignissen"
              desc="Pausiert die Welt, falls ein Ereignis deine Entscheidung braucht (Völker lösen Begegnungen sonst selbst)"
              checked={settings.autoPauseOnDraft}
              onChange={(v) => update('autoPauseOnDraft', v)}
            />

            <ToggleRow
              label="Live-Ereignis-Ticker anzeigen"
              desc="Klickbare Welt- & Dynastie-Meldungen unten links"
              checked={settings.showTicker}
              onChange={(v) => update('showTicker', v)}
            />
          </section>
        </div>

        {/* Footer */}
        <footer className="flex shrink-0 items-center justify-between border-t border-[#2a384a] bg-[#121821]/80 px-5 py-3">
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_SETTINGS })}
            className="flex items-center gap-1.5 rounded-lg border border-[#2a384a] bg-[#1a2330]/75 px-3 py-1.5 text-xs font-medium text-[#93a4b8] transition hover:border-[#67d4f1]/50 hover:text-[#eef4fa] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Standardwerte</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#67d4f1] px-4 py-1.5 text-sm font-semibold text-[#0b0f14] transition hover:bg-[#8be0f7] cursor-pointer"
          >
            Fertig
          </button>
        </footer>
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  desc,
  checked,
  onChange,
}: {
  label: string;
  desc: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <label className="obs-card flex cursor-pointer items-center justify-between gap-4 rounded-xl px-3.5 py-2.5 transition hover:border-[#67d4f1]/45">
      <div className="min-w-0">
        <div className="text-sm font-medium text-[#eef4fa]">{label}</div>
        <div className="mt-0.5 text-xs leading-snug text-[#93a4b8]">{desc}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors cursor-pointer ${
          checked
            ? 'border-[#67d4f1] bg-[#67d4f1]'
            : 'border-[#2a384a] bg-[#121821]'
        }`}
      >
        <span
          className={`block h-4 w-4 transform rounded-full shadow transition-transform ${
            checked ? 'translate-x-5 bg-[#0b0f14]' : 'translate-x-1 bg-[#93a4b8]'
          }`}
        />
      </button>
    </label>
  );
}
