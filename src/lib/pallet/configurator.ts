/**
 * Home-page quick configurator: a handful of footprints and four sliders on
 * top of the Workshop model, plus the deep link that carries the result into
 * the Workshop (and its quote form). Pure and language-free.
 */
import { BASE, PRESETS, type PalletDesign, type PresetId } from "@/lib/pallet/model";
import { sanitizeDesign } from "@/lib/pallet/quote";

export type QuickPresetId = "80x120" | "100x120" | "80x100" | `cp${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`;

/** Footprints in mm (L × W). CP sizes are the nominal chemical-industry footprints; structure is our block pallet. */
export const QUICK_PRESETS: { id: QuickPresetId; group: "standard" | "cp"; L: number; W: number; topN: number }[] = [
  { id: "80x120", group: "standard", L: 1200, W: 800, topN: 5 },
  { id: "100x120", group: "standard", L: 1200, W: 1000, topN: 7 },
  { id: "80x100", group: "standard", L: 1000, W: 800, topN: 5 },
  { id: "cp1", group: "cp", L: 1200, W: 1000, topN: 7 },
  { id: "cp2", group: "cp", L: 1200, W: 800, topN: 5 },
  { id: "cp3", group: "cp", L: 1140, W: 1140, topN: 7 },
  { id: "cp4", group: "cp", L: 1300, W: 1100, topN: 8 },
  { id: "cp5", group: "cp", L: 1140, W: 760, topN: 5 },
  { id: "cp6", group: "cp", L: 1200, W: 1000, topN: 7 },
  { id: "cp7", group: "cp", L: 1300, W: 1100, topN: 8 },
  { id: "cp8", group: "cp", L: 1140, W: 1140, topN: 7 },
  { id: "cp9", group: "cp", L: 1140, W: 1140, topN: 7 },
];

export type QuickConfig = { L: number; W: number; topN: number; /** Load the customer needs carried, kg; 0 = not given. */ load: number };

export const QUICK_LIMITS = {
  L: { min: 600, max: 2000, step: 10 },
  W: { min: 600, max: 1600, step: 10 },
  topN: { min: 3, max: 11, step: 1 },
  load: { min: 0, max: 4000, step: 50 },
} as const;

export const QUICK_DEFAULT: QuickConfig = { L: 1200, W: 800, topN: 5, load: 0 };

export function presetConfig(id: QuickPresetId, load = 0): QuickConfig {
  const p = QUICK_PRESETS.find((x) => x.id === id) ?? QUICK_PRESETS[0];
  return { L: p.L, W: p.W, topN: p.topN, load };
}

/** Which quick preset (if any) a config matches exactly. */
export function matchPreset(c: QuickConfig): QuickPresetId | null {
  return QUICK_PRESETS.find((p) => p.L === c.L && p.W === c.W && p.topN === c.topN)?.id ?? null;
}

/**
 * Full Workshop design for a quick config: a block pallet whose top boards are
 * narrowed when needed so the deck still has gaps (never wider than the base 120 mm).
 */
export function quickDesign(c: QuickConfig): PalletDesign {
  const fit = Math.floor((c.W * 0.82) / c.topN / 5) * 5;
  const topW = Math.max(60, Math.min(BASE.topW, fit));
  return sanitizeDesign({ ...BASE, L: c.L, W: c.W, topN: c.topN, topW });
}

/** Query for /pallet-workshop that rebuilds `c` there; with `quote`, the quote form opens on arrival. */
export function workshopQuery(c: QuickConfig, quote: boolean) {
  const d = quickDesign(c);
  return {
    preset: "custom",
    L: String(d.L),
    W: String(d.W),
    topN: String(d.topN),
    topW: String(d.topW),
    ...(c.load > 0 && { load: String(c.load) }),
    ...(quote && { quote: "1" }),
  };
}

export type WorkshopStart = {
  preset: PresetId | "custom";
  design: PalletDesign;
  load: number;
  openQuote: boolean;
  /** The visitor arrived with explicit dimensions (not just a preset name). */
  explicit: boolean;
};

const DESIGN_PARAMS = ["type", "L", "W", "topN", "topW", "topT", "blkH"] as const;

/** Reads a Workshop deep link (`?preset=ind`, or explicit `?L=…&W=…&topN=…`, `&load=…`, `&quote=1`); untrusted input is clamped. */
export function parseWorkshopStart(search: string): WorkshopStart | null {
  const q = new URLSearchParams(search);
  const presetParam = q.get("preset");
  const preset = presetParam === "custom" || PRESETS.some((p) => p.id === presetParam) ? (presetParam as PresetId | "custom") : null;
  const raw: Record<string, string> = {};
  for (const k of DESIGN_PARAMS) {
    const v = q.get(k);
    if (v !== null) raw[k] = v;
  }
  const explicit = Object.keys(raw).length > 0;
  if (!preset && !explicit) return null;
  const base = PRESETS.find((p) => p.id === preset);
  const design = sanitizeDesign({ ...BASE, ...base?.d, ...raw });
  const load = Math.min(QUICK_LIMITS.load.max, Math.max(0, Math.round(Number(q.get("load")) || 0)));
  return { preset: explicit ? "custom" : (preset ?? "custom"), design, load, openQuote: q.get("quote") === "1", explicit };
}
