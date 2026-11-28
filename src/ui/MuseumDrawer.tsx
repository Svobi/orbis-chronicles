import { ReactNode, useState } from 'react';
import { Camera, Crosshair, Landmark, Search } from 'lucide-react';
import { ARTIFACT_BY_ID } from '../sim/artifacts';
import { EPOCH_NAMES } from '../sim/data/catalog';
import { MEGAPROJECT_BY_ID, TRANSCENDENCE_PATH_META } from '../sim/megaprojects';
import { WONDER_BY_ID } from '../sim/mythsAndWonders';
import { HistorySnapshot, SelectionTarget, ShipPayloadKind, WorldState } from '../sim/types';
import { Vec3 } from '../sim/vec3';
import { ObservatoryDrawer } from './ObservatoryDrawer';

type MuseumTab = 'curves' | 'chronicle' | 'legends' | 'cosmos';

const TABS: { id: MuseumTab; label: string }[] = [
  { id: 'curves', label: '📈 Zeitreise & Kurven' },
  { id: 'chronicle', label: '📜 Welt-Chronik' },
  { id: 'legends', label: '🏆 Wunder & Legenden' },
  { id: 'cosmos', label: '🛸 Kosmos & Ruinen' },
];

const PAYLOAD_LABELS: Record<ShipPayloadKind, string> = {
  alien_tech: '🔬 Alien-Technologie',
  spore_plague: '🦠 Sporen-Fracht',
  friendly_aliens: '👽 Freundliche Überlebende',
  hostile_aliens: '👾 Feindselige Überlebende',
};

export interface MuseumDrawerProps {
  world: WorldState;
  onClose: () => void;
  onCaptureSnapshot: () => void;
  onSelect: (target: SelectionTarget) => void;
  onFlyTo: (pos: Vec3, targetDistance?: number) => void;
}

const fmtInt = (n: number) => Math.round(n).toLocaleString('de-DE');
const fmtTemp = (d: number) => `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(2)} °C`;
const epochLabel = (e: number) => (e > 0 ? EPOCH_NAMES[e - 1] ?? `Epoche ${e}` : '—');

export function MuseumDrawer({
  world,
  onClose,
  onCaptureSnapshot,
  onSelect,
  onFlyTo,
}: MuseumDrawerProps) {
  const [tab, setTab] = useState<MuseumTab>('curves');

  const focus = (target: SelectionTarget, pos: Vec3) => {
    onClose();
    onSelect(target);
    onFlyTo(pos, 15);
  };
  const focusTile = (tileId: number, pos: Vec3) => focus({ kind: 'tile', id: tileId }, pos);

  const headerExtra = (
    <button
      type="button"
      onClick={onCaptureSnapshot}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#67d4f1]/50 bg-[#67d4f1]/15 px-3 py-1.5 text-xs font-semibold text-[#eef4fa] transition hover:border-[#67d4f1] hover:bg-[#67d4f1]/25 cursor-pointer"
    >
      <Camera className="h-3.5 w-3.5 text-[#67d4f1]" />
      <span>Schnappschuss sichern</span>
    </button>
  );

  return (
    <ObservatoryDrawer
      title={`Planeten-Museum von ${world.planetName}`}
      subtitle={`Jahr ${world.year} · ${world.historySnapshots.length} Zeitkapseln · ${world.chronicle.length} Chronik-Einträge`}
      icon={<Landmark className="h-5 w-5 text-[#67d4f1]" />}
      headerExtra={headerExtra}
      maxWidthClass="max-w-5xl"
      onClose={onClose}
    >
      <div className="space-y-5">
        {/* Observatory Tab Navigation */}
        <nav
          aria-label="Museumsbereiche"
          className="flex gap-1.5 overflow-x-auto border-b border-[#2a384a] pb-2"
        >
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`font-display shrink-0 rounded-lg border px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? 'border-[#67d4f1]/70 bg-[#67d4f1]/15 text-[#eef4fa]'
                    : 'border-transparent bg-transparent text-[#93a4b8] hover:border-[#2a384a] hover:bg-[#1a2330]/70 hover:text-[#eef4fa]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </nav>

        {/* Active Tab View */}
        {tab === 'curves' && <CurvesTab world={world} />}
        {tab === 'chronicle' && <ChronicleTab world={world} />}
        {tab === 'legends' && <LegendsTab world={world} focus={focus} focusTile={focusTile} />}
        {tab === 'cosmos' && <CosmosTab world={world} focusTile={focusTile} />}
      </div>
    </ObservatoryDrawer>
  );
}

/* ───────────────────────────── 📈 Zeitreise & Kurven ───────────────────────────── */

function CurvesTab({ world }: { world: WorldState }) {
  const snaps = world.historySnapshots;
  const reversed = [...snaps].reverse();

  return (
    <div className="space-y-5">
      <div className="obs-card rounded-xl px-4 py-3 text-xs text-[#93a4b8]">
        Zeitkapseln halten den Zustand der Welt fest. Alle paar Jahrzehnte entsteht automatisch eine — oder du sicherst oben rechts jederzeit selbst eine neue Aufnahme.
      </div>

      {snaps.length < 2 ? (
        <div className="space-y-3">
          <p className="rounded-xl border border-dashed border-[#2a384a] bg-[#121821]/60 px-4 py-3 text-xs text-[#93a4b8]">
            {snaps.length === 0
              ? 'Noch keine Zeitkapseln vorhanden. Für Verlaufskurven braucht das Museum mindestens zwei Schnappschüsse.'
              : 'Erst eine Zeitkapsel vorhanden — sobald eine zweite hinzukommt, zeichnet das Museum die Verlaufskurven.'}
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <KpiCard label="Bevölkerung" value={fmtInt(world.citizens.length)} accent="#34d399" />
            <KpiCard label="Völker" value={fmtInt(world.civilizations.length)} accent="#67d4f1" />
            <KpiCard label="CO₂" value={`${fmtInt(world.globalCo2)} ppm`} accent="#f5b942" />
            <KpiCard label="Klima" value={fmtTemp(world.globalTempDelta)} accent="#67d4f1" />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
          <SparkChart
            title="Bevölkerung"
            snaps={snaps}
            pick={(s) => s.population}
            format={fmtInt}
            stroke="#34d399"
          />
          <SparkChart
            title="CO₂ (ppm)"
            snaps={snaps}
            pick={(s) => s.globalCo2}
            format={(v) => `${fmtInt(v)} ppm`}
            stroke="#f5b942"
          />
          <SparkChart
            title="Klimawandel (Δ °C)"
            snaps={snaps}
            pick={(s) => s.globalTempDelta}
            format={fmtTemp}
            stroke="#67d4f1"
          />
        </div>
      )}

      {reversed.length > 0 && (
        <section className="space-y-3">
          <h3 className="font-display text-sm font-semibold text-[#eef4fa]">
            ✉️ Zeitkapsel-Postkarten
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {reversed.map((s, idx) => (
              <article
                key={`${s.year}-${idx}`}
                className="obs-card space-y-2.5 rounded-xl p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display rounded-md border border-[#67d4f1]/45 bg-[#67d4f1]/12 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[#67d4f1]">
                    Jahr {s.year}
                  </span>
                  <span className="text-xs text-[#93a4b8]">Epoche: {epochLabel(s.maxEpoch)}</span>
                </div>
                <p className="text-xs italic leading-relaxed text-[#eef4fa]">„{s.headline}“</p>
                <dl className="grid grid-cols-3 gap-x-3 gap-y-2 border-t border-[#2a384a]/70 pt-2.5 text-xs">
                  <Stat label="Bewohner" value={fmtInt(s.population)} />
                  <Stat label="Völker" value={fmtInt(s.civCount)} />
                  <Stat label="Weltpunkte" value={`${fmtInt(s.worldPoints)} ⚡`} />
                  <Stat label="CO₂" value={`${fmtInt(s.globalCo2)} ppm`} />
                  <Stat label="Klima" value={fmtTemp(s.globalTempDelta)} />
                  <Stat label="Siedlungen" value={fmtInt(s.settlementCount)} />
                </dl>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function KpiCard({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <div className="obs-card rounded-xl px-3.5 py-2.5">
      <div className="text-xs text-[#93a4b8]">{label}</div>
      <div className="font-display mt-0.5 text-base font-semibold tabular-nums" style={{ color: accent }}>
        {value}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-[#93a4b8]">{label}</dt>
      <dd className="font-display truncate font-semibold tabular-nums text-[#eef4fa]">{value}</dd>
    </div>
  );
}

function SparkChart({
  title,
  snaps,
  pick,
  format,
  stroke,
}: {
  title: string;
  snaps: HistorySnapshot[];
  pick: (s: HistorySnapshot) => number;
  format: (v: number) => string;
  stroke: string;
}) {
  const W = 300;
  const H = 96;
  const padY = 8;
  const values = snaps.map(pick);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const coords = values.map((v, i) => {
    const x = (i / (values.length - 1)) * W;
    const y = H - padY - ((v - min) / range) * (H - padY * 2);
    return { x, y };
  });
  const points = coords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`);
  const line = `M${points.join(' L')}`;
  const area = `${line} L${W},${H} L0,${H} Z`;
  const gradId = `museum-grad-${title.replace(/[^a-z0-9]/gi, '')}`;
  const last = values[values.length - 1];
  const lastCoord = coords[coords.length - 1];

  return (
    <div className="obs-card space-y-2 rounded-xl p-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-display text-xs font-semibold text-[#eef4fa]">{title}</span>
        <span className="font-display text-sm font-semibold tabular-nums" style={{ color: stroke }}>
          {format(last)}
        </span>
      </div>
      <div className="rounded-lg border border-[#2a384a] bg-[#0b0f14]/80 p-1.5">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-24 w-full">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={stroke} stopOpacity={0.28} />
              <stop offset="100%" stopColor={stroke} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          {/* Crisp Observatory gridlines */}
          {[0.25, 0.5, 0.75].map((ratio) => (
            <line
              key={`h-${ratio}`}
              x1={0}
              x2={W}
              y1={H * ratio}
              y2={H * ratio}
              stroke="#2a384a"
              strokeWidth={1}
              strokeDasharray="3 3"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {[0.25, 0.5, 0.75].map((ratio) => (
            <line
              key={`v-${ratio}`}
              x1={W * ratio}
              x2={W * ratio}
              y1={0}
              y2={H}
              stroke="#2a384a"
              strokeOpacity={0.55}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <path d={area} fill={`url(#${gradId})`} />
          <path
            d={line}
            fill="none"
            stroke={stroke}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {lastCoord && (
            <circle cx={lastCoord.x} cy={lastCoord.y} r={3.5} fill={stroke} />
          )}
        </svg>
      </div>
      <div className="font-display flex justify-between gap-2 text-xs tabular-nums text-[#93a4b8]">
        <span>J. {snaps[0].year}</span>
        <span className="truncate">
          {format(min)} – {format(max)}
        </span>
        <span>J. {snaps[snaps.length - 1].year}</span>
      </div>
    </div>
  );
}

/* ───────────────────────────── 📜 Welt-Chronik ───────────────────────────── */

function ChronicleTab({ world }: { world: WorldState }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const entries = q
    ? world.chronicle.filter((e) => e.text.toLowerCase().includes(q) || String(e.year).includes(q))
    : world.chronicle;

  return (
    <div className="space-y-4">
      <label className="flex items-center gap-2.5 rounded-xl border border-[#2a384a] bg-[#121821] px-3.5 py-2.5 focus-within:border-[#67d4f1]">
        <Search className="h-4 w-4 text-[#93a4b8]" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Chronik nach Jahr oder Stichwort durchsuchen…"
          className="w-full bg-transparent text-sm text-[#eef4fa] placeholder:text-[#93a4b8] focus:outline-none"
        />
      </label>

      {entries.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[#2a384a] bg-[#121821]/60 px-4 py-5 text-center text-xs text-[#93a4b8]">
          {world.chronicle.length === 0
            ? 'Die Chronik dieser Welt ist noch leer.'
            : 'Keine Einträge passen zu deiner Suche.'}
        </p>
      ) : (
        <ol className="space-y-2 border-l border-[#2a384a] pl-4">
          {entries.map((e, idx) => (
            <li
              key={`${e.year}-${idx}`}
              className="obs-card relative flex items-start gap-2.5 rounded-xl px-3.5 py-2.5 text-xs"
            >
              <span className="absolute -left-[1.32rem] top-3.5 h-2 w-2 rounded-full bg-[#67d4f1]" />
              <span className="shrink-0 text-sm leading-none">{e.icon}</span>
              <span className="font-display shrink-0 rounded-md border border-[#2a384a] bg-[#121821] px-2 py-0.5 text-xs font-semibold tabular-nums text-[#67d4f1]">
                J. {e.year}
              </span>
              <span className="min-w-0 flex-1 leading-relaxed text-[#eef4fa]">{e.text}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/* ───────────────────────────── 🏆 Halle der Wunder & Legenden ───────────────────────────── */

function FlyButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#67d4f1]/45 bg-[#67d4f1]/12 px-2.5 py-1.5 text-xs font-semibold text-[#eef4fa] transition hover:border-[#67d4f1] hover:bg-[#67d4f1]/25 cursor-pointer"
      title="Museum schließen & Kamera dorthin fliegen"
    >
      <Crosshair className="h-3.5 w-3.5 text-[#67d4f1]" />
      <span>Hinfliegen</span>
    </button>
  );
}

function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h3 className="font-display flex items-center gap-2 text-sm font-semibold text-[#eef4fa]">
        <span>{title}</span>
        <span className="rounded-md border border-[#2a384a] bg-[#121821] px-2 py-0.5 text-xs tabular-nums text-[#93a4b8]">
          {count}
        </span>
      </h3>
      {count === 0 ? (
        <p className="rounded-xl border border-dashed border-[#2a384a] bg-[#121821]/50 px-3.5 py-3 text-xs text-[#93a4b8]">
          Noch nichts verewigt.
        </p>
      ) : (
        <div className="space-y-2">{children}</div>
      )}
    </section>
  );
}

function ProgressBar({ pct, colorHex }: { pct: number; colorHex: string }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#121821]">
      <div
        className="h-full rounded-full transition-all"
        style={{ width: `${Math.max(0, Math.min(100, pct))}%`, backgroundColor: colorHex }}
      />
    </div>
  );
}

const rowClass = 'obs-card flex items-center gap-3 rounded-xl px-3.5 py-2.5';

function LegendsTab({
  world,
  focus,
  focusTile,
}: {
  world: WorldState;
  focus: (target: SelectionTarget, pos: Vec3) => void;
  focusTile: (tileId: number, pos: Vec3) => void;
}) {
  const civName = (id: number) =>
    world.civilizations.find((c) => c.id === id)?.name ?? 'Vergangenes Volk';

  return (
    <div className="space-y-6">
      <Section title="🏛️ Weltwunder" count={world.wonders.length}>
        {world.wonders.map((w) => {
          const meta = WONDER_BY_ID.get(w.id);
          return (
            <div key={w.id} className={rowClass}>
              <span className="text-xl">{meta?.icon ?? '🏛️'}</span>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-display truncate text-sm font-semibold text-[#eef4fa]">
                    {meta?.label ?? w.id}
                  </span>
                  <span
                    className={`font-display shrink-0 font-semibold tabular-nums ${
                      w.completedYear !== null ? 'text-[#34d399]' : 'text-[#f5b942]'
                    }`}
                  >
                    {w.completedYear !== null ? `✓ Jahr ${w.completedYear}` : `${Math.round(w.progress)} %`}
                  </span>
                </div>
                <ProgressBar pct={w.progress} colorHex={w.progress >= 100 ? '#34d399' : '#f5b942'} />
                <div className="text-xs text-[#93a4b8]">
                  {civName(w.civId)} · begonnen J. {w.startedYear}
                </div>
              </div>
              <FlyButton onClick={() => focusTile(w.tileId, w.pos)} />
            </div>
          );
        })}
      </Section>

      <Section title="🔮 Mythen, Religionen & Philosophien" count={world.myths.length}>
        {world.myths.map((m) => (
          <div key={m.id} className={rowClass}>
            <span className="text-xl">{m.icon}</span>
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="font-display truncate text-sm font-semibold text-[#eef4fa]">{m.name}</div>
              <div className="text-xs text-[#93a4b8]">
                Gegründet J. {m.foundedYear} von {civName(m.originCivId)} · {m.followerCivIds.length}{' '}
                Anhänger-Völker
              </div>
              <div className="text-xs font-medium text-[#67d4f1]">{m.bonusSummary}</div>
            </div>
          </div>
        ))}
      </Section>

      <Section title="🏆 Meisterwerke" count={world.masterworks.length}>
        {world.masterworks.map((m) => (
          <div key={m.id} className={rowClass}>
            <span className="text-xl">{m.icon}</span>
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="font-display truncate text-sm font-semibold text-[#eef4fa]">{m.name}</div>
              <div className="text-xs text-[#93a4b8]">
                von {m.creatorName} ({civName(m.civId)}) · J. {m.yearCreated}
              </div>
              <div className="text-xs font-medium text-[#f5b942]">{m.bonusDesc}</div>
            </div>
          </div>
        ))}
      </Section>

      <Section title="🗿 Helden-Denkmäler" count={world.monuments.length}>
        {world.monuments.map((m) => {
          const tile = world.tiles[m.tileId];
          return (
            <div key={m.id} className={rowClass}>
              <span className="text-xl">🗿</span>
              <div className="min-w-0 flex-1">
                <div className="font-display truncate text-sm font-semibold text-[#eef4fa]">
                  {m.heroName}
                </div>
                <div className="text-xs text-[#93a4b8]">
                  {m.heroTitle} · errichtet J. {m.yearBuilt}
                </div>
              </div>
              {tile && (
                <FlyButton onClick={() => focus({ kind: 'settlement', id: m.settlementId }, tile.center)} />
              )}
            </div>
          );
        })}
      </Section>

      <Section title="✨ Legendäre Artefakte" count={world.artifacts.length}>
        {world.artifacts.map((a) => {
          const meta = ARTIFACT_BY_ID.get(a.id);
          const target: SelectionTarget =
            a.holderKind === 'citizen' && a.holderCitizenId !== null
              ? { kind: 'citizen', id: a.holderCitizenId }
              : a.holderKind === 'settlement' && a.holderSettlementId !== null
                ? { kind: 'settlement', id: a.holderSettlementId }
                : { kind: 'tile', id: a.tileId };
          return (
            <div key={a.id} className={rowClass}>
              <span className="text-xl">{meta?.icon ?? '✨'}</span>
              <div className="min-w-0 flex-1">
                <div className="font-display truncate text-sm font-semibold text-[#eef4fa]">
                  {meta?.label ?? a.id}
                </div>
                <div className="text-xs text-[#93a4b8]">
                  {a.ownerCivId !== null ? civName(a.ownerCivId) : 'Herrenlos'} ·{' '}
                  {a.holderKind === 'dropped'
                    ? 'liegt auf der Kugel'
                    : a.holderKind === 'citizen'
                      ? 'getragen'
                      : 'in einer Stadt verwahrt'}
                </div>
              </div>
              <FlyButton onClick={() => focus(target, a.pos)} />
            </div>
          );
        })}
      </Section>
    </div>
  );
}

/* ───────────────────────────── 🛸 Kosmos & Ruinen ───────────────────────────── */

function CosmosTab({
  world,
  focusTile,
}: {
  world: WorldState;
  focusTile: (tileId: number, pos: Vec3) => void;
}) {
  const civName = (id: number | null) =>
    id !== null ? world.civilizations.find((c) => c.id === id)?.name ?? `Volk ${id}` : null;

  return (
    <div className="space-y-6">
      {world.transcendence && (
        <section className="obs-card space-y-1.5 rounded-xl border-[#f5b942]/60 bg-[#f5b942]/8 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-sm font-semibold text-[#f5b942]">
              {TRANSCENDENCE_PATH_META[world.transcendence.path].icon} Transzendenz: {world.transcendence.title}
            </span>
            <span className="font-display rounded-md border border-[#34d399]/50 bg-[#34d399]/15 px-2 py-0.5 text-xs font-semibold tabular-nums text-[#34d399]">
              Epoche 10 · J. {world.transcendence.year}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-[#eef4fa]">
            <strong className="font-semibold">{world.transcendence.civName}</strong> — {world.transcendence.summary}
          </p>
        </section>
      )}

      <Section title="🌌 Galaktische Megaprojekte" count={world.megaprojects.length}>
        {world.megaprojects.map((m) => {
          const def = MEGAPROJECT_BY_ID.get(m.id);
          const done = m.completedYear !== null;
          const names = m.contributorCivIds.map((id) => civName(id)).join(', ');
          return (
            <div key={m.id} className={rowClass}>
              <span className="text-xl">{def?.icon ?? '🌌'}</span>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-display truncate text-sm font-semibold text-[#eef4fa]">
                    {def?.label ?? m.id}
                  </span>
                  <span
                    className={`font-display shrink-0 font-semibold tabular-nums ${
                      done ? 'text-[#34d399]' : 'text-[#67d4f1]'
                    }`}
                  >
                    {done ? `✓ Jahr ${m.completedYear}` : `${Math.round(m.progress)} %`}
                  </span>
                </div>
                <ProgressBar pct={m.progress} colorHex={done ? '#34d399' : '#67d4f1'} />
                <div className="text-xs text-[#93a4b8]">
                  {def?.bonusDesc}
                  {names ? ` · Mitwirkende: ${names}` : ''}
                </div>
              </div>
            </div>
          );
        })}
      </Section>

      <Section title="🛸 Abgestürzte Raumschiffe" count={world.crashedShips.length}>
        {world.crashedShips.map((ship) => (
          <div key={ship.id} className={rowClass}>
            <span className="text-xl">🛸</span>
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-display truncate text-sm font-semibold text-[#eef4fa]">
                  {PAYLOAD_LABELS[ship.payload]}
                </span>
                <span
                  className={`font-display shrink-0 rounded-md border px-2 py-0.5 text-xs font-semibold tabular-nums ${
                    ship.resolved
                      ? 'border-[#34d399]/45 bg-[#34d399]/12 text-[#34d399]'
                      : 'border-[#67d4f1]/45 bg-[#67d4f1]/12 text-[#67d4f1]'
                  }`}
                >
                  {ship.resolved ? 'Gelöst' : `${Math.round(ship.studyProgress)} %`}
                </span>
              </div>
              <ProgressBar
                pct={ship.studyProgress}
                colorHex={ship.resolved ? '#34d399' : '#67d4f1'}
              />
              <div className="text-xs text-[#93a4b8]">
                Absturz J. {ship.crashedYear}
                {civName(ship.investigatedByCivId)
                  ? ` · untersucht von ${civName(ship.investigatedByCivId)}`
                  : ''}
                {ship.resolved && ship.techName ? ` · ${ship.techName}` : ''}
              </div>
            </div>
            <FlyButton onClick={() => focusTile(ship.tileId, ship.pos)} />
          </div>
        ))}
      </Section>

      <Section title="☄️ Meteoritenkrater" count={world.meteorSites.length}>
        {world.meteorSites.map((site) => {
          const remaining = Math.max(0, world.tiles[site.tileId]?.resourceAmount ?? 0);
          const pct = site.initialAmount > 0 ? (remaining / site.initialAmount) * 100 : 0;
          return (
            <div key={site.id} className={rowClass}>
              <span className="text-xl">☄️</span>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-display truncate text-sm font-semibold text-[#eef4fa]">
                    {site.resourceName}
                  </span>
                  <span className="font-display shrink-0 font-semibold tabular-nums text-[#f5b942]">
                    {remaining <= 0
                      ? 'Erschöpft'
                      : `${fmtInt(remaining)} / ${fmtInt(site.initialAmount)}`}
                  </span>
                </div>
                <ProgressBar pct={pct} colorHex="#f5b942" />
                <div className="text-xs text-[#93a4b8]">
                  Einschlag J. {site.impactYear} ·{' '}
                  {site.researchedByCivIds.length > 0
                    ? `erforscht von ${site.researchedByCivIds.map((id) => civName(id)).join(', ')}`
                    : 'noch unerforscht'}
                </div>
              </div>
              <FlyButton onClick={() => focusTile(site.tileId, site.pos)} />
            </div>
          );
        })}
      </Section>

      <Section title="🏚️ Uralte Ruinen" count={world.ruins.length}>
        {world.ruins.map((ruin) => {
          const done = ruin.excavationProgress >= 100;
          return (
            <div key={ruin.id} className={rowClass}>
              <span className="text-xl">🏚️</span>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-display truncate text-sm font-semibold text-[#eef4fa]">
                    {ruin.originalName}
                  </span>
                  <span
                    className={`font-display shrink-0 font-semibold tabular-nums ${
                      done ? 'text-[#34d399]' : 'text-[#f5b942]'
                    }`}
                  >
                    {Math.round(ruin.excavationProgress)} %
                  </span>
                </div>
                <ProgressBar pct={ruin.excavationProgress} colorHex={done ? '#34d399' : '#f5b942'} />
                <p className={`text-xs leading-snug ${done ? 'text-[#eef4fa]' : 'italic text-[#93a4b8]'}`}>
                  {done
                    ? `📜 ${ruin.loreSummary}`
                    : 'Ein Geheimnis liegt unter dem Staub — wartet auf Archäologen & Gelehrte…'}
                </p>
              </div>
              <FlyButton onClick={() => focusTile(ruin.tileId, ruin.pos)} />
            </div>
          );
        })}
      </Section>
    </div>
  );
}
