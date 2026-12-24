/**
 * Mutable animation state shared by a scene and whatever drives it (GSAP
 * timelines, ScrollTrigger, UI toggles). Components read it every rendered
 * frame instead of going through React state, so a tween never re-renders
 * the tree; the driver calls `invalidate()` to request frames.
 */
export type StageMotion = {
  /** 0 = assembled, 1 = parts scattered around the studio (per-part staggered). */
  scatter: number;
  /** Vertical gap between assembly layers, metres (mid-air alignment and exploded view). */
  lift: number;
  /** Outward spread of the boards across their width, as a fraction (exploded view). */
  spread: number;
  /** 0 = nails hidden above the deck, 1 = all nails seated (per-nail staggered). */
  nails: number;
  /** Studio light level 0..1. */
  light: number;
  /** 0 = assembled, 1 = parts lying in tidy piles by kind, as they leave the saw. */
  lay: number;
  /** Opacity of the ISPM-15 mark, 0..1 (the production story burns it in after the kiln). */
  stamp: number;
};

export function createMotion(init: Partial<StageMotion> = {}): StageMotion {
  return { scatter: 0, lift: 0, spread: 0, nails: 1, light: 1, lay: 0, stamp: 1, ...init };
}

export const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
export const smooth = (n: number) => {
  const t = clamp01(n);
  return t * t * (3 - 2 * t);
};

/** Per-item progress for a 0..1 driver, offset by `delay` (0..1) and squeezed so every item still reaches 1. */
export function staggered(progress: number, delay: number, spread = 0.35) {
  return smooth((progress * (1 + spread) - delay * spread));
}
