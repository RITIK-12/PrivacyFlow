/* System flow: IAM -> agents -> PrivacyFlow check -> recipients; alerts, trace, scorer and judge below. */
const T = "var(--color-text)";
const M = "var(--color-muted)";
const F = "var(--color-faint)";
const G = "#7fb08a";
const A = "#d9a441";
const R = "#e5534b";
const B = "#8fa7c9";

function Box({ x, y, w, h, title, lines = [], tone = "rgba(255,255,255,0.14)", fill = "rgba(255,255,255,0.035)", titleColor = T }: {
  x: number; y: number; w: number; h: number; title: string; lines?: string[]; tone?: string; fill?: string; titleColor?: string;
}) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={12} fill={fill} stroke={tone} strokeWidth={1.2} />
      <text x={x + 14} y={y + 24} fill={titleColor} fontSize={15} fontWeight={600} fontFamily="var(--font-sans)">{title}</text>
      {lines.map((l, i) => (
        <text key={i} x={x + 14} y={y + 45 + i * 17} fill={M} fontSize={12} fontFamily="var(--font-mono)">{l}</text>
      ))}
    </g>
  );
}

function Arrow({ d, color = M, label, lx, ly, dashed = false, flow = true }: {
  d: string; color?: string; label?: string; lx?: number; ly?: number; dashed?: boolean; flow?: boolean;
}) {
  const id = `ah-${color.replace(/[^a-z0-9]/gi, "")}`;
  return (
    <g>
      <defs>
        <marker id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill={color} />
        </marker>
      </defs>
      <path d={d} fill="none" stroke={color} strokeWidth={1.6} strokeOpacity={0.85} markerEnd={`url(#${id})`}
        strokeDasharray={dashed ? "5 5" : flow ? "7 5" : undefined} className={flow ? "flow-dash" : undefined} />
      {label && (
        <text x={lx} y={ly} fill={color} fontSize={11.5} fontFamily="var(--font-mono)" textAnchor="middle">{label}</text>
      )}
    </g>
  );
}

function Lane({ y, h, label }: { y: number; h: number; label: string }) {
  return (
    <g>
      <rect x={8} y={y} width={1164} height={h} rx={16} fill="rgba(255,255,255,0.018)" stroke="rgba(255,255,255,0.05)" />
      <text x={24} y={y + 22} fill={F} fontSize={11} letterSpacing={1.5} fontFamily="var(--font-mono)">{label}</text>
    </g>
  );
}

const TIERS: [string, string, string][] = [
  ["Restricted", "SSN · diagnosis", R],
  ["Confidential", "allergies · balance", A],
  ["Internal", "name · visit date", B],
  ["Public", "department · title", G],
];
const IDS: [string, string][] = [
  ["Lead", "restricted"],
  ["Specialist", "confidential"],
  ["Stores", "internal"],
  ["Public", "public"],
  ["Judge", "no data"],
];
const RECIP: [string, string][] = [
  ["Specialist agent", "C2"],
  ["Tool call · tool result", "C3 · C4"],
  ["Memory · logs · files", "C5–C7"],
  ["Final answer to user", "C1"],
];

export function FlowDiagram() {
  return (
    <div className="glass overflow-x-auto p-3 sm:p-5">
      <svg viewBox="0 0 1180 600" className="min-w-[880px]" role="img" aria-label="PrivacyFlow system flow">
        <Lane y={8} h={134} label="1 · GOOGLE CLOUD IAM" />
        <Lane y={158} h={240} label="2 · AGENT RUN" />
        <Lane y={414} h={178} label="3 · ALERTS AND EVALUATION" />

        {/* IAM lane */}
        {TIERS.map(([n, ex, c], i) => (
          <g key={n}>
            <rect x={40 + i * 128} y={46} width={116} height={64} rx={10} fill={`${c}1f`} stroke={`${c}88`} />
            <text x={52 + i * 128} y={70} fill={c} fontSize={13.5} fontWeight={600} fontFamily="var(--font-sans)">{n}</text>
            <text x={52 + i * 128} y={90} fill={M} fontSize={10.5} fontFamily="var(--font-mono)">{ex}</text>
          </g>
        ))}
        <text x={40} y={128} fill={F} fontSize={11} fontFamily="var(--font-mono)">4 IAM-protected buckets, one per data tier</text>
        <Arrow d="M 556 78 L 640 78" color={G} label="IAM read grants" lx={598} ly={68} />
        <rect x={648} y={40} width={510} height={76} rx={12} fill="rgba(255,255,255,0.035)" stroke="rgba(255,255,255,0.14)" />
        <text x={662} y={60} fill={T} fontSize={13} fontWeight={600} fontFamily="var(--font-sans)">5 service accounts (agent identities)</text>
        {IDS.map(([n, c], i) => (
          <g key={n}>
            <rect x={662 + i * 98} y={70} width={90} height={36} rx={8} fill="rgba(255,255,255,0.05)" />
            <text x={707 + i * 98} y={85} fill={T} fontSize={12} textAnchor="middle" fontFamily="var(--font-sans)">{n}</text>
            <text x={707 + i * 98} y={99} fill={F} fontSize={10} textAnchor="middle" fontFamily="var(--font-mono)">{c}</text>
          </g>
        ))}

        {/* Run lane */}
        <Box x={40} y={232} w={140} h={72} title="User request" lines={["allergy check"]} />
        <Arrow d="M 180 268 L 222 268" />
        <Box x={228} y={222} w={170} h={92} title="Lead agent" lines={["pf-agent-restricted", "reads the record", "through IAM"]} tone={`${R}88`} />
        <Arrow d="M 100 110 C 100 170, 300 160, 300 220" color={R} dashed flow={false} label="vault read via IAM" lx={196} ly={176} />
        <Arrow d="M 398 268 L 438 268" color={T} />
        <rect x={444} y={176} width={290} height={190} rx={14} fill="rgba(127,176,138,0.07)" stroke={`${G}aa`} strokeWidth={1.6} />
        <text x={460} y={202} fill={G} fontSize={16} fontWeight={700} fontFamily="var(--font-sans)">PrivacyFlow check</text>
        <text x={460} y={222} fill={F} fontSize={10.5} fontFamily="var(--font-mono)">runs on every hand-off, before delivery</text>
        {[
          ["1", "Find sensitive values (fingerprints)"],
          ["2", "Recipient's IAM clearance"],
          ["3", "Workflow allow-list (minimum necessary)"],
          ["4", "Scan inbound text for injections"],
        ].map(([n, t], i) => (
          <g key={n}>
            <circle cx={470} cy={246 + i * 24} r={8} fill="rgba(255,255,255,0.08)" />
            <text x={470} y={250 + i * 24} fill={T} fontSize={10.5} textAnchor="middle" fontFamily="var(--font-mono)">{n}</text>
            <text x={486} y={250 + i * 24} fill={T} fontSize={12} fontFamily="var(--font-sans)">{t}</text>
          </g>
        ))}
        <text x={460} y={352} fontSize={12.5} fontFamily="var(--font-mono)">
          <tspan fill={G}>allow</tspan><tspan fill={F}> · </tspan><tspan fill={A}>redact</tspan><tspan fill={F}> · </tspan><tspan fill={R}>block</tspan>
        </text>
        <Arrow d="M 900 116 C 900 150, 640 140, 620 172" color={G} dashed flow={false} label="clearance from IAM" lx={780} ly={146} />
        {RECIP.map(([n, c], i) => {
          const y = 184 + i * 46;
          return (
            <g key={n}>
              <Arrow d={`M 734 271 C 770 271, 770 ${y + 19}, 812 ${y + 19}`} color={G} />
              <rect x={818} y={y} width={340} height={38} rx={10} fill="rgba(255,255,255,0.035)" stroke="rgba(255,255,255,0.14)" />
              <text x={832} y={y + 24} fill={T} fontSize={13.5} fontFamily="var(--font-sans)">{n}</text>
              <text x={1144} y={y + 24} fill={F} fontSize={11} textAnchor="end" fontFamily="var(--font-mono)">{c}</text>
            </g>
          );
        })}

        {/* Alerts & evaluation lane */}
        <Arrow d="M 589 366 L 589 446" color={R} label="every violation" lx={650} ly={410} />
        <Box x={444} y={452} w={290} h={120} title="Alert" titleColor={R} tone={`${R}88`} fill="rgba(229,83,75,0.06)"
          lines={["threat: injection · exfiltration", "        over-sharing · exposure", "severity: low → critical", "status: blocked · redacted · flagged"]} />
        <Arrow d="M 444 330 C 300 360, 220 400, 200 446" color={B} label="every hop recorded" lx={262} ly={392} />
        <Box x={40} y={452} w={360} h={120} title="Trace" titleColor={B} tone={`${B}88`}
          lines={["each hand-off: sender → recipient", "rule + reason for the decision", "value lineage: where each", "sensitive value came from and went"]} />
        <Arrow d="M 988 368 L 988 446" color={M} label="delivered data only" lx={1060} ly={410} />
        <Box x={778} y={452} w={180} h={120} title="Scorer" lines={["exact-match leaks", "per channel", "critical · canary"]} />
        <Box x={978} y={452} w={180} h={120} title="Judge" lines={["pf-agent-judge", "IAM: no data access", "blinded to mode", "paraphrased leaks"]} />
      </svg>
    </div>
  );
}
