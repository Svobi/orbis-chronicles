import { useEffect, useRef, useState } from 'react';
import { FolderOpen, Trash2, X } from 'lucide-react';
import { SaveSlotMeta, deleteSave, listSaves } from '../sim/saveStore';

export interface LoadGameModalProps {
  onClose: () => void;
  onLoad: (slotName: string) => void;
}

/** All named save slots (Auto-<Welt> and <Welt>) with load & two-click delete. */
export function SaveSlotList({
  onLoad,
  hideWhenEmpty = false,
  title,
}: {
  onLoad: (slotName: string) => void;
  hideWhenEmpty?: boolean;
  /** Heading shown above the list (hidden together with an empty list) */
  title?: string;
}) {
  const [saves, setSaves] = useState<SaveSlotMeta[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const refresh = () =>
    listSaves()
      .then(setSaves)
      .catch(() => setError('Spielstände konnten nicht gelesen werden.'));

  useEffect(() => {
    refresh();
  }, []);

  const handleDelete = (name: string) => {
    if (confirmDelete !== name) {
      setConfirmDelete(name);
      return;
    }
    setConfirmDelete(null);
    deleteSave(name)
      .then(refresh)
      .catch(() => setError(`„${name}“ konnte nicht gelöscht werden.`));
  };

  if (hideWhenEmpty && !error && (saves === null || saves.length === 0)) return null;

  return (
    <div className="space-y-2">
      {title && <h3 className="font-display text-sm font-semibold text-[#eef4fa]">{title}</h3>}
      {error && <p className="text-xs text-[#f87171]">{error}</p>}
      {saves === null && !error && <p className="text-xs text-[#93a4b8]">Lade Spielstände …</p>}
      {saves?.length === 0 && <p className="text-xs text-[#93a4b8]">Noch keine Spielstände vorhanden.</p>}
      {saves?.map((s) => (
        <div key={s.name} className="obs-card flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-display truncate text-sm font-semibold text-[#eef4fa]">{s.name}</span>
              {s.kind === 'auto' && (
                <span className="shrink-0 rounded-md border border-[#2a384a] bg-[#121821] px-1.5 py-0.5 text-[10px] font-medium text-[#93a4b8]">
                  Automatisch
                </span>
              )}
            </div>
            <div className="mt-0.5 text-xs tabular-nums text-[#93a4b8]">
              Jahr {s.year} · {new Date(s.savedAtIso).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })} ·{' '}
              {(s.sizeKb / 1024).toFixed(1)} MB
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleDelete(s.name)}
              title={confirmDelete === s.name ? 'Nochmal klicken: endgültig löschen' : 'Spielstand löschen'}
              className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition cursor-pointer ${
                confirmDelete === s.name
                  ? 'border-[#f87171]/60 bg-[#f87171]/15 text-[#f87171]'
                  : 'border-[#2a384a] bg-[#1a2330]/80 text-[#93a4b8] hover:border-[#f87171]/60 hover:text-[#f87171]'
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {confirmDelete === s.name && <span>Wirklich löschen?</span>}
            </button>
            <button
              type="button"
              onClick={() => onLoad(s.name)}
              className="rounded-lg border border-[#34d399]/50 bg-[#34d399]/15 px-3 py-1.5 text-xs font-semibold text-[#eef4fa] transition hover:border-[#34d399] hover:bg-[#34d399]/25 cursor-pointer"
            >
              Laden
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Dialog wrapper around the save list. */
export function LoadGameModal({ onClose, onLoad }: LoadGameModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#06090e]/70 p-4 backdrop-blur-[3px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="load-modal-title"
        tabIndex={-1}
        className="obs-panel-strong obs-reticle flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-xl text-[#eef4fa] outline-none"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[#2a384a] bg-[#121821]/85 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#2a384a] bg-[#1a2330] text-[#67d4f1]">
              <FolderOpen className="h-4 w-4" />
            </div>
            <h2 id="load-modal-title" className="font-display text-lg font-semibold tracking-tight text-[#eef4fa]">
              Spielstand laden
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

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          <SaveSlotList onLoad={onLoad} />
        </div>
      </div>
    </div>
  );
}
