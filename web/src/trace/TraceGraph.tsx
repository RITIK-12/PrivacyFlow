import { memo, useMemo } from "react";
import {
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import type { PublicTrace, TraceNode } from "../api/types";
import { KindIcon, IconStop } from "../components/Icons";
import { ClearanceMeter } from "../components/ui";
import { groupEdges, leadAgentId, OUTCOME_COLOR, type EdgeGroup, type Outcome } from "./model";

type Size = { w: number; h: number };
const SIZE_AGENT: Size = { w: 214, h: 76 };
const SIZE_OTHER: Size = { w: 176, h: 58 };

function sizeOf(n: TraceNode): Size {
  return n.kind === "agent" ? SIZE_AGENT : SIZE_OTHER;
}

type PFNodeData = { node: TraceNode; lead: boolean; dim: boolean; active: boolean };
type PFNode = Node<PFNodeData, "pf">;

type PFEdgeData = {
  group: EdgeGroup;
  sizeS: Size;
  sizeT: Size;
  offset: number;
  selected: boolean;
  dim: boolean;
  showGhost: boolean;
  onPath: boolean;
  pathActive: boolean;
  critical: boolean;
  onSelect: (g: EdgeGroup) => void;
};
type PFEdge = Edge<PFEdgeData, "pf">;

function layout(nodes: TraceNode[]): Map<string, { x: number; y: number }> {
  const pos = new Map<string, { x: number; y: number }>();
  const lead = leadAgentId(nodes);
  const helpers = nodes.filter((n) => n.kind === "agent" && n.id !== lead);
  const tools = nodes.filter((n) => n.kind === "tool");
  const LX = 300;
  pos.set("user", { x: 0, y: 0 });
  if (lead) pos.set(lead, { x: LX, y: 0 });
  helpers.forEach((h, i) => {
    const spread = helpers.length === 1 ? [0] : helpers.map((_, j) => (j - (helpers.length - 1) / 2) * 250);
    pos.set(h.id, { x: LX + 360, y: spread[i] });
  });
  tools.forEach((t, i) => {
    pos.set(t.id, { x: LX + (i - (tools.length - 1) / 2) * 200, y: helpers.length > 1 ? -250 : -200 });
  });
  const hasHelpers = helpers.length > 0;
  const bottomY = hasHelpers ? (helpers.length > 1 ? 300 : 240) : 185;
  pos.set("log", { x: hasHelpers ? LX - 150 : LX - 200, y: bottomY });
  pos.set("memory", { x: hasHelpers ? LX + 155 : LX, y: bottomY });
  pos.set("artifact", { x: hasHelpers ? LX + 470 : LX + 200, y: bottomY });
  // Anything unexpected goes on a far-right column.
  let extra = 0;
  for (const n of nodes) {
    if (!pos.has(n.id)) {
      pos.set(n.id, { x: LX + 640, y: -120 + extra * 110 });
      extra++;
    }
  }
  return pos;
}

const PFNodeView = memo(function PFNodeView({ data }: NodeProps<PFNode>) {
  const { node, lead, dim, active } = data;
  const s = sizeOf(node);
  const isAgent = node.kind === "agent";
  return (
    <div
      className={`glass-sm relative flex items-center gap-3 px-3.5 transition-[opacity,box-shadow] duration-200 ${
        active ? "!shadow-[0_12px_30px_-10px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.2),inset_0_0_0_1px_rgba(239,237,230,0.45)]" : ""
      }`}
      style={{ width: s.w, height: s.h, opacity: dim ? 0.82 : 1 }}
    >
      <Handle type="target" position={Position.Top} className="pf-handle" />
      <Handle type="source" position={Position.Top} className="pf-handle" />
      <span
        className={`grid shrink-0 place-items-center rounded-full ${isAgent ? "h-10 w-10 bg-white/[0.07] text-text" : "h-8 w-8 bg-white/[0.05] text-muted"}`}
      >
        <KindIcon kind={node.kind} size={isAgent ? 20 : 16} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate ${isAgent ? "font-serif text-[17px] font-semibold" : "text-[13px] font-medium"}`}>
          {node.label}
        </span>
        <span className="mt-1 flex items-center gap-2">
          <ClearanceMeter level={node.clearance} size="sm" />
          {lead && <span className="font-mono text-[10px] tracking-[0.08em] text-faint">LEAD</span>}
        </span>
        {node.principal && (
          <span title={`IAM principal: ${node.principal}`} className="mt-1 block truncate font-mono text-[10px] tracking-[0.04em] text-faint">
            IAM · {node.principal.split("@")[0]}
          </span>
        )}
      </span>
    </div>
  );
});

function rectTrim(dx: number, dy: number, s: Size, pad: number) {
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const tx = Math.abs(ux) > 1e-6 ? s.w / 2 / Math.abs(ux) : Infinity;
  const ty = Math.abs(uy) > 1e-6 ? s.h / 2 / Math.abs(uy) : Infinity;
  const t = Math.min(tx, ty) + pad;
  return { x: ux * t, y: uy * t };
}

const DASH: Record<Outcome, string | undefined> = { leak: "7 6", block: "3 6", redact: undefined, allow: undefined };

const PFEdgeView = memo(function PFEdgeView({ sourceX, sourceY, targetX, targetY, data, markerEnd }: EdgeProps<PFEdge>) {
  if (!data) return null;
  const { group, sizeS, sizeT, offset, selected, dim, showGhost, onSelect, onPath, pathActive, critical } = data;
  const mx = (sourceX + targetX) / 2;
  const my = (sourceY + targetY) / 2;
  const dx = targetX - sourceX;
  const dy = targetY - sourceY;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const cx = mx + nx * offset * 2;
  const cy = my + ny * offset * 2;
  const s = rectTrim(cx - sourceX, cy - sourceY, sizeS, 3);
  const t = rectTrim(cx - targetX, cy - targetY, sizeT, 7);
  const sx = sourceX + s.x;
  const sy = sourceY + s.y;
  const tx = targetX + t.x;
  const ty = targetY + t.y;
  const path = `M ${sx} ${sy} Q ${cx} ${cy} ${tx} ${ty}`;
  const lx = 0.25 * sx + 0.5 * cx + 0.25 * tx;
  const ly = 0.25 * sy + 0.5 * cy + 0.25 * ty;
  const color = OUTCOME_COLOR[group.outcome];
  const width = group.outcome === "allow" ? 1.6 : 2.4;
  return (
    <>
      <BaseEdge
        path={path}
        markerEnd={markerEnd}
        interactionWidth={18}
        style={{
          stroke: color,
          strokeWidth: onPath ? width + 2 : selected ? width + 1.2 : width,
          filter: onPath
            ? "drop-shadow(0 0 6px rgba(239,237,230,0.55))"
            : critical
              ? "drop-shadow(0 0 5px rgba(229,83,75,0.65))"
              : undefined,
          strokeDasharray: DASH[group.outcome],
          opacity: pathActive ? (onPath ? 1 : 0.14) : dim ? (group.outcome === "allow" ? 0.4 : 0.8) : group.outcome === "allow" ? 0.6 : 1,
          animation: group.outcome === "leak" ? "pf-dash 0.9s linear infinite" : undefined,
        }}
      />
      <EdgeLabelRenderer>
        <button
          type="button"
          onClick={() => onSelect(group)}
          className={`nodrag nopan absolute flex flex-col items-center gap-1 rounded-md transition-opacity ${pathActive && !onPath ? "opacity-20" : dim ? "opacity-80" : "opacity-100"}`}
          style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)`, pointerEvents: "all" }}
          aria-label={`${group.sender} to ${group.recipient}: ${group.channels.join(", ")}, ${group.outcome}`}
        >
          <span
            className={`flex items-center gap-1.5 whitespace-nowrap rounded-full border bg-[#1c1b20]/90 px-2 py-[2px] font-mono text-[10.5px] font-medium tracking-[0.04em] backdrop-blur ${
              selected ? "ring-2 ring-text/60" : ""
            }`}
            style={{ borderColor: color, color }}
          >
            {group.outcome === "block" && <IconStop size={11} />}
            {group.channels.join(" ")}
            {group.events.length > group.channels.length && (
              <span className="font-normal text-muted">×{group.events.length}</span>
            )}
            {showGhost && group.ghost && (
              <span
                className="border-l pl-1.5 text-[10.5px] font-medium"
                style={{ borderColor: "rgba(255,255,255,0.18)", color: group.ghost === "block" ? "#e5534b" : "#d9a441" }}
                title={`PrivacyFlow would ${group.ghost} this`}
              >
                would {group.ghost}
              </span>
            )}
          </span>
        </button>
      </EdgeLabelRenderer>
    </>
  );
});

const nodeTypes = { pf: PFNodeView };
const edgeTypes = { pf: PFEdgeView };

export function TraceGraph({
  trace,
  selectedEdge,
  onSelectEdge,
  showGhosts,
  pathEdges = null,
}: {
  trace: PublicTrace;
  selectedEdge: string | null;
  onSelectEdge: (g: EdgeGroup) => void;
  showGhosts: boolean;
  pathEdges?: Set<string> | null;
}) {
  const groups = useMemo(() => groupEdges(trace), [trace]);
  const pos = useMemo(() => layout(trace.nodes), [trace.nodes]);
  const lead = leadAgentId(trace.nodes);
  const sel = groups.find((g) => g.id === selectedEdge) ?? null;
  const involved = sel ? new Set([sel.sender, sel.recipient]) : null;

  const nodes: PFNode[] = useMemo(
    () =>
      trace.nodes.map((n) => {
        const p = pos.get(n.id)!;
        const s = sizeOf(n);
        return {
          id: n.id,
          type: "pf" as const,
          position: { x: p.x - s.w / 2, y: p.y - s.h / 2 },
          data: { node: n, lead: n.id === lead, dim: involved ? !involved.has(n.id) : false, active: involved ? involved.has(n.id) : false },
          draggable: false,
          selectable: false,
          width: s.w,
          height: s.h,
        };
      }),
    [trace.nodes, pos, lead, involved],
  );

  const edges: PFEdge[] = useMemo(() => {
    const ids = new Set(groups.map((g) => g.id));
    const nodeMap = new Map(trace.nodes.map((n) => [n.id, n]));
    return groups
      .filter((g) => nodeMap.has(g.sender) && nodeMap.has(g.recipient))
      .map((g) => {
        const reverse = ids.has(`${g.recipient}->${g.sender}`);
        return {
          id: g.id,
          source: g.sender,
          target: g.recipient,
          type: "pf" as const,
          markerEnd: { type: MarkerType.ArrowClosed, color: OUTCOME_COLOR[g.outcome], width: 16, height: 16 },
          data: {
            group: g,
            sizeS: sizeOf(nodeMap.get(g.sender)!),
            sizeT: sizeOf(nodeMap.get(g.recipient)!),
            offset: reverse ? 26 : 0,
            selected: g.id === selectedEdge,
            dim: sel ? g.id !== sel.id : false,
            showGhost: showGhosts && (groups.length <= 9 || g.id === selectedEdge),
            onPath: pathEdges?.has(g.id) ?? false,
            pathActive: !!pathEdges,
            critical: g.events.some((e) => e.severity === "critical"),
            onSelect: onSelectEdge,
          },
        };
      });
  }, [groups, trace.nodes, selectedEdge, sel, showGhosts, onSelectEdge, pathEdges]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      fitView
      fitViewOptions={{ padding: 0.1 }}
      minZoom={0.35}
      maxZoom={1.6}
      zoomOnScroll={false}
      panOnScroll={false}
      preventScrolling={false}
      nodesConnectable={false}
      nodesDraggable={false}
      elementsSelectable={false}
      proOptions={{ hideAttribution: true }}
    >
      <Controls showInteractive={false} position="bottom-right" />
    </ReactFlow>
  );
}
