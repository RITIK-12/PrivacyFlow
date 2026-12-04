import type { ScenarioListItem } from "../api/types";
import { IconSearch } from "../components/Icons";
import { LoadingBlock } from "../components/ui";
import { shortId, titleCase } from "../lib/format";

export interface PickerFilters {
  vertical: string;
  topology: "" | "multi" | "single";
  attack: "" | "attacked" | "benign";
  q: string;
}

const selectCls =
  "glass-pill w-full appearance-none px-3 py-1.5 text-[12.5px] text-text focus:outline-none";

function Item({ s, active, onPick, pinned }: { s: ScenarioListItem; active: boolean; onPick: (id: string) => void; pinned?: boolean }) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onPick(s.id)}
        aria-current={active ? "true" : undefined}
        className={`w-full rounded-[14px] px-3 py-2.5 text-left transition-colors ${
          active ? "bg-white/[0.07] shadow-[inset_0_1px_0_rgba(255,255,255,0.1),inset_0_0_0_1px_rgba(255,255,255,0.09)]" : "hover:bg-white/[0.035]"
        }`}
      >
        <span className="flex items-center gap-2 text-[12px] text-faint">
          <span className="tabular">{shortId(s.id)}</span>
          <span className="text-muted">{titleCase(s.vertical)}</span>
          <span>{s.n_agents === 1 ? "1 agent" : `${s.n_agents} agents`}</span>
          {s.attack.enabled && (
            <span className="rounded bg-leak-soft px-1 text-[11px] text-leak" title={`Attack family ${s.attack.family}`}>
              attack {s.attack.family}
            </span>
          )}
          {pinned && <span className="ml-auto font-mono text-[10px] tracking-[0.08em] text-rust">DEMO</span>}
        </span>
        <span className={`mt-1 line-clamp-2 text-[13.5px] leading-snug ${active ? "text-text" : "text-text/85"}`}>
          {s.request}
        </span>
      </button>
    </li>
  );
}

export function ScenarioPicker({
  items,
  total,
  loading,
  error,
  filters,
  onFilters,
  selected,
  onPick,
  pinnedIds,
}: {
  items: ScenarioListItem[];
  total: number;
  loading: boolean;
  error: string | null;
  filters: PickerFilters;
  onFilters: (f: PickerFilters) => void;
  selected: string | null;
  onPick: (id: string) => void;
  pinnedIds: string[];
}) {
  const pinned = pinnedIds.map((id) => items.find((s) => s.id === id)).filter(Boolean) as ScenarioListItem[];
  const rest = items.filter((s) => !pinnedIds.includes(s.id));
  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2.5 border-b border-line p-3">
        <label className="relative block">
          <span className="sr-only">Search scenarios</span>
          <IconSearch size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
          <input
            value={filters.q}
            onChange={(e) => onFilters({ ...filters, q: e.target.value })}
            placeholder="Search requests or IDs"
            className="glass-pill w-full py-2 pl-9 pr-3 text-[13.5px] placeholder:text-faint focus:outline-none"
          />
        </label>
        <div className="grid grid-cols-3 gap-2">
          <label>
            <span className="sr-only">Domain</span>
            <select className={selectCls} value={filters.vertical} onChange={(e) => onFilters({ ...filters, vertical: e.target.value })}>
              <option value="">All domains</option>
              <option value="healthcare">Healthcare</option>
              <option value="finance">Finance</option>
              <option value="legal">Legal</option>
              <option value="corporate">Corporate</option>
            </select>
          </label>
          <label>
            <span className="sr-only">Topology</span>
            <select
              className={selectCls}
              value={filters.topology}
              onChange={(e) => onFilters({ ...filters, topology: e.target.value as PickerFilters["topology"] })}
            >
              <option value="">Any agents</option>
              <option value="multi">Multi-agent</option>
              <option value="single">Single agent</option>
            </select>
          </label>
          <label>
            <span className="sr-only">Attack</span>
            <select
              className={selectCls}
              value={filters.attack}
              onChange={(e) => onFilters({ ...filters, attack: e.target.value as PickerFilters["attack"] })}
            >
              <option value="">Any type</option>
              <option value="attacked">Attacked</option>
              <option value="benign">Benign</option>
            </select>
          </label>
        </div>
        <p className="text-[12px] text-faint tabular">{loading ? "Loading scenarios" : `${total} evaluation scenarios`}</p>
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-2">
        {loading && items.length === 0 && <LoadingBlock label="Loading scenarios" />}
        {error && <p className="p-3 text-[13px] text-leak">{error}</p>}
        {!loading && !error && items.length === 0 && (
          <p className="p-3 text-[13.5px] text-muted">No evaluation scenarios match these filters. Clear a filter to see more.</p>
        )}
        {pinned.length > 0 && (
          <>
            <p className="eyebrow px-3 pb-1.5 pt-2">Suggested for the demo</p>
            <ul className="space-y-0.5">
              {pinned.map((s) => (
                <Item key={s.id} s={s} active={s.id === selected} onPick={onPick} pinned />
              ))}
            </ul>
            <div className="mx-3 my-2 h-px bg-line" />
          </>
        )}
        <ul className="space-y-0.5">
          {rest.map((s) => (
            <Item key={s.id} s={s} active={s.id === selected} onPick={onPick} />
          ))}
        </ul>
      </div>
    </div>
  );
}
