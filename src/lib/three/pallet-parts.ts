/**
 * Turns the Pallet Workshop geometry (`@/lib/pallet/model`, millimetres) into
 * scene-ready parts for the React Three Fiber views: metres, centred on the
 * origin, grouped into assembly layers, plus the nail heads where the top deck
 * is fixed to what carries it. Pure and framework-free.
 */
import { geometry, type PalletDesign, type PartKind } from "@/lib/pallet/model";

export type Vec3 = [number, number, number];

/** Bottom-up order the pallet is built in: runners → blocks/stringers → cross boards → top deck. */
export const LAYER: Record<PartKind, number> = { bottom: 0, block: 1, stringer: 1, cross: 2, top: 3 };
export const LAYER_COUNT = 4;

export type PalletPart = {
  id: string;
  kind: PartKind;
  layer: number;
  /** Board size in metres, always laid out with its long side on x (see `rotY`). */
  size: Vec3;
  /** Centre of the part in metres; y = 0 is the floor. */
  pos: Vec3;
  /** Quarter turn about y for parts whose long side runs along z, so the wood grain follows the board. */
  rotY: number;
  /** Deterministic 0..1 value per part, for tone and texture offset variation. */
  seed: number;
};

export type PalletNail = { pos: Vec3 };

export type PalletParts = {
  parts: PalletPart[];
  nails: PalletNail[];
  /** Overall length (x), width (z) and height (y) in metres. */
  size: { L: number; W: number; H: number };
};

const MM = 0.001;

function hash(i: number) {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function palletParts(d: PalletDesign): PalletParts {
  const { boxes, H } = geometry(d);
  const parts: PalletPart[] = boxes.map((b, i) => {
    const dx = b.x1 - b.x0;
    const dy = b.y1 - b.y0;
    const dz = b.z1 - b.z0;
    const alongZ = dz > dx;
    return {
      id: `${b.k}-${i}`,
      kind: b.k,
      layer: LAYER[b.k],
      size: (alongZ ? [dz, dy, dx] : [dx, dy, dz]).map((n) => n * MM) as Vec3,
      pos: [(b.x0 + dx / 2 - d.L / 2) * MM, (b.y0 + dy / 2) * MM, (b.z0 + dz / 2 - d.W / 2) * MM],
      rotY: alongZ ? Math.PI / 2 : 0,
      seed: hash(i + 1),
    };
  });

  // Two nails wherever a top board crosses a cross board (block pallet) or a stringer (stringer pallet).
  const nails: PalletNail[] = [];
  const tops = boxes.filter((b) => b.k === "top");
  const supports = boxes.filter((b) => b.k === (d.type === "blok" ? "cross" : "stringer"));
  for (const t of tops) {
    for (const s of supports) {
      const x0 = Math.max(t.x0, s.x0);
      const x1 = Math.min(t.x1, s.x1);
      const z0 = Math.max(t.z0, s.z0);
      const z1 = Math.min(t.z1, s.z1);
      if (x1 - x0 < 10 || z1 - z0 < 10) continue;
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      // Spread the pair across the board's width, inset from its edges.
      const acrossX = t.x1 - t.x0 < t.z1 - t.z0;
      const spreadMM = ((acrossX ? x1 - x0 : z1 - z0) / 2) * 0.55;
      for (const sgn of [-1, 1]) {
        const nx = acrossX ? cx + sgn * spreadMM : cx;
        const nz = acrossX ? cz : cz + sgn * spreadMM;
        nails.push({ pos: [(nx - d.L / 2) * MM, t.y1 * MM, (nz - d.W / 2) * MM] });
      }
    }
  }

  return { parts, nails, size: { L: d.L * MM, W: d.W * MM, H: H * MM } };
}
