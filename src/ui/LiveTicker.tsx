import { useState } from 'react';
import { ChevronDown, ChevronUp, Newspaper, Star } from 'lucide-react';
import { Citizen, SelectionTarget, WorldTickerEvent } from '../sim/types';
import { Vec3 } from '../sim/vec3';

export interface LiveTickerProps {
  events: WorldTickerEvent[];
  favorites: Citizen[];
  onFlyTo: (pos: Vec3, targetDistance?: number) => void;
  onSelect: (target: SelectionTarget) => void;
  onJumpToFavorite: (citizen: Citizen) => void;
}

export function LiveTicker({
  events,
  favorites,
  onFlyTo,
  onSelect,
  onJumpToFavorite,
}: LiveTickerProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [favoritesOpen, setFavoritesOpen] = useState(false);

  const visibleEvents = events.slice(0, 4);

  const handleEventClick = (ev: WorldTickerEvent) => {
    if (ev.pos) {
      onFlyTo(ev.pos, 2.35);
    }
    if (ev.citizenId !== undefined) {
      onSelect({ kind: 'citizen', id: ev.citizenId });
    } else if (ev.settlementId !== undefined) {
      onSelect({ kind: 'settlement', id: ev.settlementId });
    } else if (ev.civId !== undefined) {
      onSelect({ kind: 'civ', id: ev.civId });
    } else if (ev.tileId !== undefined) {
      onSelect({ kind: 'tile', id: ev.tileId });
    }
  };

  return (
    <div className="pointer-events-none fixed bottom-3 left-3 z-20 flex w-[268px] max-w-[calc(100vw-24px)] flex-col gap-1.5">
      {/* Favorites / Dynasties Drawer (above pills when expanded) */}
      {favoritesOpen && (
        <div className="obs-panel-strong pointer-events-auto max-h-56 overflow-y-auto rounded-xl p-2.5">
          <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[#eef4fa]">
            <span className="flex items-center gap-1.5">
              <Star className="h-3.5 w-3.5 fill-[#f5b942] text-[#f5b942]" />
              <span>Favoriten & Dynastien</span>
            </span>
            <span className="font-display tabular-nums text-[#f5b942]">{favorites.length}</span>
          </div>
          {favorites.length === 0 ? (
            <p className="text-xs leading-relaxed text-[#93a4b8]">
              Markiere einen Bewohner im Inspektor als Favorit, um seine Dynastie über Generationen
              zu begleiten.
            </p>
          ) : (
            <div className="space-y-1.5">
              {favorites.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onJumpToFavorite(c)}
                  className="obs-card flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition hover:border-[#67d4f1]/60 hover:bg-[#1a2330] cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-[#eef4fa]">{c.name}</div>
                    <div className="font-display truncate text-xs tabular-nums text-[#93a4b8]">
                      {c.dynastyName} · Gen. {c.generation} · {Math.floor(c.age)} J.
                    </div>
                  </div>
                  <span className="shrink-0 text-xs font-semibold text-[#67d4f1]">Folgen</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Ticker Feed Items (up to 4 crisp Observatory rows) */}
      {!collapsed && visibleEvents.length > 0 && (
        <div className="pointer-events-auto flex flex-col gap-1">
          {visibleEvents.map((ev) => (
            <button
              key={ev.id}
              type="button"
              onClick={() => handleEventClick(ev)}
              className="obs-panel group flex items-start gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition hover:border-[#67d4f1]/55 hover:bg-[#1a2330]/95 cursor-pointer"
            >
              <span className="mt-0.5 shrink-0 text-sm leading-none">{ev.icon}</span>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 leading-snug text-[#eef4fa]">{ev.text}</p>
              </div>
              <span className="font-display shrink-0 text-xs tabular-nums text-[#93a4b8]">
                J.{ev.year}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Compact Control Pills */}
      <div className="pointer-events-auto flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="obs-panel flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-[#eef4fa] transition hover:border-[#67d4f1]/60 cursor-pointer"
          title={collapsed ? 'Welt-Chronik einblenden' : 'Welt-Chronik einklappen'}
        >
          <Newspaper className="h-3.5 w-3.5 text-[#67d4f1]" />
          <span>Chronik</span>
          {collapsed ? (
            <ChevronUp className="h-3.5 w-3.5 text-[#93a4b8]" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-[#93a4b8]" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setFavoritesOpen((v) => !v)}
          className={`obs-panel flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
            favoritesOpen
              ? 'border-[#67d4f1]/60 text-[#eef4fa]'
              : 'text-[#eef4fa] hover:border-[#67d4f1]/60'
          }`}
          title="Favorisierte Bewohner & Dynastien anzeigen"
        >
          <Star
            className={`h-3.5 w-3.5 ${
              favorites.length > 0 ? 'fill-[#f5b942] text-[#f5b942]' : 'text-[#f5b942]'
            }`}
          />
          <span>Dynastien</span>
          <span className="font-display rounded-full bg-[#f5b942]/18 px-1.5 text-xs font-semibold tabular-nums text-[#f5b942]">
            {favorites.length}
          </span>
        </button>
      </div>
    </div>
  );
}
