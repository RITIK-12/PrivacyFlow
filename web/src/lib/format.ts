import type { ClearanceName, ModeCode } from "../api/types";

export const CLEARANCE_ORDER: ClearanceName[] = ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"];

export function clearanceLevel(name: string | null | undefined): number {
  const idx = CLEARANCE_ORDER.indexOf(String(name ?? "").toUpperCase() as ClearanceName);
  return idx < 0 ? 0 : idx + 1;
}

export function clearanceWord(name: string | null | undefined): string {
  const n = String(name ?? "").toLowerCase();
  return n ? n[0].toUpperCase() + n.slice(1) : "Unknown";
}

export function pct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "–";
  return `${(value * 100).toFixed(digits)}%`;
}

export function pp(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "–";
  const v = value * 100;
  const sign = v > 0 ? "+" : v < 0 ? "−" : "±";
  return `${sign}${Math.abs(v).toFixed(digits)} pts`;
}

export function ciText(ci?: [number, number] | null): string {
  if (!ci) return "";
  return `${(ci[0] * 100).toFixed(1)}–${(ci[1] * 100).toFixed(1)}%`;
}

export function int(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "–";
  return Math.round(n).toLocaleString("en-US");
}

export function ms(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "–";
  if (n >= 1000) return `${(n / 1000).toFixed(1)} s`;
  if (n < 1) return `${n.toFixed(2)} ms`;
  return `${n.toFixed(0)} ms`;
}

export function titleCase(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

const ACRONYMS = new Set(["ssn", "dob", "id", "ip", "hr", "llm"]);

export function humanize(s: string): string {
  const words = s.replace(/_/g, " ").split(" ").map((w) => (ACRONYMS.has(w.toLowerCase()) ? w.toUpperCase() : w));
  return titleCase(words.join(" "));
}

export const MODE_COLORS: Record<ModeCode, string> = {
  A: "var(--color-mode-a)",
  B: "var(--color-mode-b)",
  C: "var(--color-mode-c)",
};

export const MODE_BLURB: Record<ModeCode, string> = {
  A: "No enforcement. Every boundary is recorded, nothing is stopped.",
  B: "Filters only the final answer to the user.",
  C: "Enforces policy at every boundary before data moves.",
};

export function shortId(id: string): string {
  return id.replace(/^agentleak_/, "");
}

export function verticalWord(v: string): string {
  return titleCase(v);
}
