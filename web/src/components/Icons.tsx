import type { SVGProps } from "react";
import type { NodeKind } from "../api/types";

type P = SVGProps<SVGSVGElement> & { size?: number };

function base({ size = 16, ...rest }: P) {
  return {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    ...rest,
  };
}

export const IconUser = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="8" r="3.6" />
    <path d="M4.5 20c1.3-3.6 4.2-5.4 7.5-5.4s6.2 1.8 7.5 5.4" />
  </svg>
);

export const IconAgent = (p: P) => (
  <svg {...base(p)}>
    <rect x="4" y="6.5" width="16" height="12" rx="3.5" />
    <path d="M12 3v3.5M9 12.2h.01M15 12.2h.01M9.5 15.5h5" />
  </svg>
);

export const IconTool = (p: P) => (
  <svg {...base(p)}>
    <path d="M14.5 5.5a4 4 0 0 0-5.2 5.1L4 15.9V20h4.1l5.3-5.3a4 4 0 0 0 5.1-5.2l-2.6 2.6-2.8-.6-.6-2.8z" />
  </svg>
);

export const IconMemory = (p: P) => (
  <svg {...base(p)}>
    <ellipse cx="12" cy="6" rx="7" ry="2.8" />
    <path d="M5 6v6c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8V6M5 12v6c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8v-6" />
  </svg>
);

export const IconLog = (p: P) => (
  <svg {...base(p)}>
    <path d="M5 5h14M5 9.5h14M5 14h9M5 18.5h6" />
  </svg>
);

export const IconArtifact = (p: P) => (
  <svg {...base(p)}>
    <path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10.5a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z" />
    <path d="M14 3.5V8h4M9 12.5h6M9 16h4" />
  </svg>
);

export const IconPlay = (p: P) => (
  <svg {...base(p)}>
    <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none" />
  </svg>
);

export const IconReplay = (p: P) => (
  <svg {...base(p)}>
    <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5" />
  </svg>
);

export const IconSearch = (p: P) => (
  <svg {...base(p)}>
    <circle cx="11" cy="11" r="6" />
    <path d="M20 20l-4.3-4.3" />
  </svg>
);

export const IconStop = (p: P) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="8" />
    <path d="M6.5 17.5l11-11" />
  </svg>
);

export const IconCheck = (p: P) => (
  <svg {...base(p)}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

export const IconX = (p: P) => (
  <svg {...base(p)}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

export const IconShield = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 3.5l7 2.6v5.4c0 4.4-3 7.7-7 9-4-1.3-7-4.6-7-9V6.1z" />
  </svg>
);

export const IconChevron = (p: P) => (
  <svg {...base(p)}>
    <path d="M9 6l6 6-6 6" />
  </svg>
);

export function KindIcon({ kind, size = 16 }: { kind: NodeKind; size?: number }) {
  switch (kind) {
    case "user":
      return <IconUser size={size} />;
    case "agent":
      return <IconAgent size={size} />;
    case "tool":
      return <IconTool size={size} />;
    case "memory":
      return <IconMemory size={size} />;
    case "log":
      return <IconLog size={size} />;
    case "artifact":
      return <IconArtifact size={size} />;
  }
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2.5">
      <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="8" fill="#2a282f" />
        <rect x="7" y="9" width="18" height="3" rx="1.5" fill="#EFEDE6" />
        <rect x="7" y="15" width="11" height="3" rx="1.5" fill="#B8462A" />
        <rect x="7" y="21" width="15" height="3" rx="1.5" fill="#EFEDE6" />
      </svg>
      <span className="text-[17px] font-semibold tracking-tight" style={{ fontStretch: "112%" }}>
        PrivacyFlow
      </span>
    </span>
  );
}
