import * as THREE from "three";
import type { PartKind } from "@/lib/pallet/model";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/**
 * Pine PBR maps. The deck species are cut from a photo of real boards
 * (public/textures, built by scripts/build-pine-textures.py) and washed to
 * their tone; end grain, and any other colour, is painted per pixel.
 *
 * Painted faces:
 * Each board or block gets its own seed: the growth rings come from cutting a
 * slightly tilted log at a seeded height and depth, so every face shows its
 * own mix of straight stripes and cathedral arches. No two parts share a grain.
 * The stock is clean, defect-free: no knots, splits or blue stain.
 *
 * Per part there are two textures:
 *  - `map`  sRGB colour (earlywood/latewood bands, fibre streaks)
 *  - `data` linear: R = height (for `bumpMap`), G = roughness (for `roughnessMap`)
 * Packing height and roughness into one canvas halves the memory.
 *
 * The grain runs along u (texture x). Parts are laid out with their long side
 * on local x (see `pallet-parts.ts`), so it follows the board.
 */

export type PineMaps = { map: THREE.CanvasTexture; data: THREE.CanvasTexture };
export type PineQuality = "high" | "medium";
export type PineSlot = "board" | "block";

/** Species shown with the photographed boards, and the wash that takes the photo to their tone. */
const PHOTO_WASH: Record<number, string | null> = {
  0xd8b57e: null, // pine
  0xe6cfa2: "rgba(255,244,222,0.28)", // spruce: paler
  0xe9dbb8: "rgba(250,240,222,0.5)", // poplar: nearly white, faint grain
  0xc99b6e: "rgba(205,152,112,0.5)", // beech: even, pinkish tan
};
const PHOTO_END: Tones = { early: [216, 181, 138], late: [180, 138, 94] };
const ATLAS = { rows: 6, w: 2048, h: 192, mm: 1200 };

type Atlas = { colour: HTMLImageElement; data: HTMLImageElement };
let atlas: Atlas | null = null;
let atlasLoad: Promise<Atlas> | null = null;

function loadAtlas() {
  const image = async (src: string) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    return img;
  };
  atlasLoad ??= Promise.all([image("/textures/pine-boards.webp"), image("/textures/pine-boards-data.webp")]).then(
    ([colour, data]) => (atlas = { colour, data }),
  );
  // A failed download may be retried by the next scene.
  atlasLoad.catch(() => {
    atlasLoad = null;
  });
  return atlasLoad;
}

/** Cuts one face from the atlas: its own board, stretch and mirroring, so no two parts look alike. */
function cutFace(a: Atlas, hex: number, seed: number, slot: PineSlot, colC: HTMLCanvasElement, datC: HTMLCanvasElement) {
  const rand = mulberry32(seed * 7919 + 17);
  const row = seed % ATLAS.rows;
  const flipX = rand() > 0.5;
  const flipY = rand() > 0.5;
  // Blocks show a short piece of a board, boards nearly all of it.
  const sw = slot === "block" ? (150 / ATLAS.mm) * ATLAS.w * 1.25 : ATLAS.w * (0.86 + rand() * 0.14);
  const sx = rand() * (ATLAS.w - sw);
  const age = rand();
  for (const [c, img] of [
    [colC, a.colour],
    [datC, a.data],
  ] as const) {
    const x = c.getContext("2d");
    if (!x) continue;
    x.save();
    x.imageSmoothingQuality = "high";
    x.translate(flipX ? c.width : 0, flipY ? c.height : 0);
    x.scale(flipX ? -1 : 1, flipY ? -1 : 1);
    x.drawImage(img, sx, row * ATLAS.h, sw, ATLAS.h, 0, 0, c.width, c.height);
    x.restore();
  }
  const x = colC.getContext("2d");
  if (!x) return;
  const wash = PHOTO_WASH[hex];
  if (wash) {
    x.fillStyle = wash;
    x.fillRect(0, 0, colC.width, colC.height);
  }
  // Boards from different logs: some a little darker and redder than others.
  x.fillStyle = `rgba(120,66,24,${(age * 0.13).toFixed(3)})`;
  x.fillRect(0, 0, colC.width, colC.height);
  // Fibre finer than the photo, for close-ups.
  const lines = slot === "block" ? 260 : 170;
  for (let i = 0; i < lines; i++) {
    x.fillStyle = rand() > 0.5 ? "rgba(92,52,20,0.05)" : "rgba(255,238,205,0.06)";
    x.fillRect(rand() * colC.width - 60, rand() * colC.height, 60 + rand() * colC.width * 0.4, 1);
  }
}

/** Canvas sizes and the physical size (mm) each canvas represents on the part's main face. */
const SIZES: Record<PineQuality, Record<PineSlot, { w: number; h: number; mmW: number; mmH: number }>> = {
  high: {
    board: { w: 2048, h: 192, mmW: 1150, mmH: 145 },
    block: { w: 512, h: 384, mmW: 150, mmH: 110 },
  },
  medium: {
    board: { w: 1024, h: 96, mmW: 1150, mmH: 145 },
    block: { w: 256, h: 192, mmW: 150, mmH: 110 },
  },
};
const END_SIZE: Record<PineQuality, number> = { high: 256, medium: 128 };
const END_VARIANTS = 3;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seeded 2D value noise, 0..1, with smooth interpolation. */
function valueNoise(rand: () => number) {
  const N = 256;
  const vals = new Float32Array(N);
  const perm = new Uint8Array(N * 2);
  for (let i = 0; i < N; i++) {
    vals[i] = rand();
    perm[i] = i;
  }
  for (let i = N - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = perm[i];
    perm[i] = perm[j];
    perm[j] = t;
  }
  for (let i = 0; i < N; i++) perm[N + i] = perm[i];
  const at = (x: number, y: number) => vals[perm[(perm[x & 255] + y) & 511]];
  return (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const a = at(xi, yi);
    const b = at(xi + 1, yi);
    const c = at(xi, yi + 1);
    const d = at(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

type Tones = { early: [number, number, number]; late: [number, number, number] };

function tones(hex: number, shift: number): Tones {
  const base = new THREE.Color(hex);
  // Under ACES the raw pine tone reads orange; pull saturation in a little and lift earlywood towards straw.
  const early = base.clone().offsetHSL(0.012, -0.14, 0.1 + shift);
  const late = base.clone().offsetHSL(0, 0.0, -0.13 + shift);
  const rgb = (c: THREE.Color): [number, number, number] => [c.r * 255, c.g * 255, c.b * 255];
  return { early: rgb(early), late: rgb(late) };
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/** Long-grain face: flat-sawn pine with tilted-log ring geometry. */
function paintFace(hex: number, seed: number, size: { w: number; h: number; mmW: number; mmH: number }) {
  const rand = mulberry32(seed * 7919 + 17);
  const noise = valueNoise(rand);
  const { w, h, mmW, mmH } = size;
  // Where the pith runs relative to this face, how the log was tilted, how wide the rings grew.
  const pithY = (rand() - 0.5) * mmH * 4;
  const depth = 90 + rand() * 200;
  const tilt = (rand() - 0.5) * 0.06;
  const spacing = 2.6 + rand() * 2.2;
  const waveA = 1.5 + rand() * 3.5;
  const waveF = 0.0015 + rand() * 0.003;
  const waveP = rand() * Math.PI * 2;
  const { early, late } = tones(hex, (rand() - 0.5) * 0.05);

  const colC = canvas(w, h);
  const datC = canvas(w, h);
  const cx = colC.getContext("2d");
  const dx = datC.getContext("2d");
  if (!cx || !dx) return { colC, datC };
  const col = cx.createImageData(w, h);
  const dat = dx.createImageData(w, h);
  const sx = mmW / w;
  const sy = mmH / h;
  for (let y = 0; y < h; y++) {
    const vmm = y * sy;
    for (let x = 0; x < w; x++) {
      const umm = x * sx;
      // Low-frequency warp so the rings meander like real growth.
      const warp = (noise(umm * 0.006, vmm * 0.03) - 0.5) * 9 + (noise(umm * 0.02 + 40, vmm * 0.08) - 0.5) * 2.5;
      const dy = vmm - mmH / 2 - pithY + warp + Math.sin(umm * waveF + waveP) * waveA;
      const dz = depth + umm * tilt;
      const r = Math.sqrt(dy * dy + dz * dz) / spacing;
      const f = r - Math.floor(r);
      // Latewood: a darker, denser band with a soft start and a crisp outer edge.
      const lw = smoothstep(0.55, 0.78, f) * (1 - smoothstep(0.9, 0.995, f));
      // Fibre streaks stretched along the board, and fine resin ducts.
      const fibre = noise(umm * 0.09, vmm * 1.9) - 0.5;
      const duct = noise(umm * 0.35 + 90, vmm * 5) > 0.86 ? 1 : 0;
      const tone = (noise(umm * 0.0025 + 7, vmm * 0.01) - 0.5) * 0.08;
      const k = lw * 0.5 + duct * 0.08;
      const shade = 1 + fibre * 0.07 + tone;
      const i = (y * w + x) * 4;
      col.data[i] = Math.min(255, (early[0] + (late[0] - early[0]) * k) * shade);
      col.data[i + 1] = Math.min(255, (early[1] + (late[1] - early[1]) * k) * shade);
      col.data[i + 2] = Math.min(255, (early[2] + (late[2] - early[2]) * k) * shade);
      col.data[i + 3] = 255;
      // Height: latewood stands slightly proud of the softer earlywood after planing and brushing.
      dat.data[i] = Math.min(255, Math.max(0, 124 + lw * 44 + fibre * 40));
      // Roughness: latewood is denser and a touch smoother.
      dat.data[i + 1] = Math.min(255, Math.max(0, 255 * (0.8 - lw * 0.06 + fibre * 0.05)));
      dat.data[i + 2] = 0;
      dat.data[i + 3] = 255;
    }
  }
  cx.putImageData(col, 0, 0);
  dx.putImageData(dat, 0, 0);
  return { colC, datC };
}

/** End grain: concentric rings around a pith that usually lies outside the cut face. */
function paintEnd(hex: number, seed: number, n: number) {
  const rand = mulberry32(seed * 104729 + 3);
  const noise = valueNoise(rand);
  const px = (rand() - 0.5) * n * 2.4;
  const py = n * (1.1 + rand() * 1.4);
  const spacing = n * (0.05 + rand() * 0.03);
  // Next to photographed faces the cut ends take the photo's own early- and latewood tones.
  const { early, late } = hex in PHOTO_WASH ? PHOTO_END : tones(hex, -0.06);
  const colC = canvas(n, n);
  const datC = canvas(n, n);
  const cx = colC.getContext("2d");
  const dx = datC.getContext("2d");
  if (!cx || !dx) return { colC, datC };
  const col = cx.createImageData(n, n);
  const dat = dx.createImageData(n, n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const ddx = x - n / 2 - px;
      const ddy = y - py;
      const warp = (noise(x * 0.03, y * 0.03) - 0.5) * spacing * 0.8;
      const r = (Math.sqrt(ddx * ddx + ddy * ddy) + warp) / spacing;
      const f = r - Math.floor(r);
      const lw = smoothstep(0.55, 0.78, f) * (1 - smoothstep(0.9, 1, f));
      const pore = noise(x * 0.9, y * 0.9) - 0.5;
      const shade = 0.93 + pore * 0.08;
      const i = (y * n + x) * 4;
      col.data[i] = (early[0] + (late[0] - early[0]) * lw) * shade;
      col.data[i + 1] = (early[1] + (late[1] - early[1]) * lw) * shade;
      col.data[i + 2] = (early[2] + (late[2] - early[2]) * lw) * shade;
      col.data[i + 3] = 255;
      dat.data[i] = 120 + pore * 90 + lw * 30;
      dat.data[i + 1] = 255 * (0.9 - lw * 0.08);
      dat.data[i + 2] = 0;
      dat.data[i + 3] = 255;
    }
  }
  cx.putImageData(col, 0, 0);
  dx.putImageData(dat, 0, 0);
  return { colC, datC };
}

/** Pressed chipwood (pres blok) face. */
function paintChip(seed: number, n: number) {
  const rand = mulberry32(seed + 5);
  const colC = canvas(n, n);
  const datC = canvas(n, n);
  const cx = colC.getContext("2d");
  const dx = datC.getContext("2d");
  if (cx && dx) {
    cx.fillStyle = "#c9a774";
    cx.fillRect(0, 0, n, n);
    dx.fillStyle = "rgb(128,235,0)";
    dx.fillRect(0, 0, n, n);
    for (let i = 0; i < n * 6; i++) {
      const x = rand() * n;
      const y = rand() * n;
      const w = 1 + rand() * (n / 32);
      const h = 1 + rand() * (n / 64);
      const a = rand() * Math.PI;
      const shade = rand();
      cx.save();
      cx.translate(x, y);
      cx.rotate(a);
      cx.fillStyle = `rgba(${90 + shade * 90},${58 + shade * 55},${22 + shade * 20},${0.25 + rand() * 0.35})`;
      cx.fillRect(-w / 2, -h / 2, w, h);
      cx.restore();
      dx.save();
      dx.translate(x, y);
      dx.rotate(a);
      dx.fillStyle = `rgb(${60 + shade * 150},${200 + shade * 50},0)`;
      dx.fillRect(-w / 2, -h / 2, w, h);
      dx.restore();
    }
  }
  return { colC, datC };
}

function toMaps({ colC, datC }: { colC: HTMLCanvasElement; datC: HTMLCanvasElement }, anisotropy: number, wrap = false): PineMaps {
  const map = new THREE.CanvasTexture(colC);
  map.colorSpace = THREE.SRGBColorSpace;
  const data = new THREE.CanvasTexture(datC);
  data.colorSpace = THREE.NoColorSpace;
  for (const t of [map, data]) {
    t.anisotropy = anisotropy;
    if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  }
  return { map, data };
}

/**
 * Cache of pine maps for one quality level. Maps are keyed by wood tone, part
 * class and slot (the part's index), so re-building a pallet after a size
 * change reuses them: painting happens once per part, not on every keystroke.
 */
export class PineLibrary {
  private maps = new Map<string, PineMaps>();
  private listeners = new Set<() => void>();
  private disposed = false;
  constructor(
    private quality: PineQuality = "high",
    private anisotropy = 8,
  ) {}

  face(hex: number, slot: PineSlot, index: number): PineMaps {
    const key = `f:${hex}:${slot}:${index}`;
    let m = this.maps.get(key);
    if (!m) {
      const seed = (slot === "block" ? 5003 : 11) + index * 131;
      m = hex in PHOTO_WASH ? this.photoFace(hex, seed, slot) : toMaps(paintFace(hex, seed, SIZES[this.quality][slot]), this.anisotropy);
      this.maps.set(key, m);
    }
    return m;
  }

  /** Calls `fn` when photographed faces have been painted after their download, so a scene can draw a new frame. */
  onPaint(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** A face from the photo; a flat board tone (never a blank) until the photo has arrived. */
  private photoFace(hex: number, seed: number, slot: PineSlot): PineMaps {
    const { w, h } = SIZES[this.quality][slot];
    const colC = canvas(w, h);
    // Relief and roughness carry less detail than colour: half the size is enough.
    const datC = canvas(w / 2, h / 2);
    if (atlas) {
      cutFace(atlas, hex, seed, slot, colC, datC);
      return toMaps({ colC, datC }, this.anisotropy);
    }
    for (const [c, fill] of [
      [colC, "#dbb98f"],
      [datC, "rgb(128,189,0)"],
    ] as const) {
      const x = c.getContext("2d");
      if (!x) continue;
      x.fillStyle = fill;
      x.fillRect(0, 0, c.width, c.height);
    }
    const maps = toMaps({ colC, datC }, this.anisotropy);
    loadAtlas()
      .then((a) => {
        if (this.disposed) return;
        cutFace(a, hex, seed, slot, colC, datC);
        maps.map.needsUpdate = true;
        maps.data.needsUpdate = true;
        this.listeners.forEach((fn) => fn());
      })
      // Offline or blocked: the plain tone stays.
      .catch(() => {});
    return maps;
  }

  end(hex: number, index: number): PineMaps {
    const v = index % END_VARIANTS;
    const key = `e:${hex}:${v}`;
    let m = this.maps.get(key);
    if (!m) {
      m = toMaps(paintEnd(hex, 31 + v * 17, END_SIZE[this.quality]), this.anisotropy);
      this.maps.set(key, m);
    }
    return m;
  }

  chip(): PineMaps {
    let m = this.maps.get("chip");
    if (!m) {
      m = toMaps(paintChip(77, this.quality === "high" ? 256 : 128), this.anisotropy, true);
      this.maps.set("chip", m);
    }
    return m;
  }

  dispose() {
    this.disposed = true;
    this.maps.forEach((m) => {
      m.map.dispose();
      m.data.dispose();
    });
    this.maps.clear();
  }
}

type SharedEntry = { lib: PineLibrary; refs: number; timer: ReturnType<typeof setTimeout> | null };
const shared = new Map<PineQuality, SharedEntry>();

/**
 * Library shared by every pallet of one quality on the page (the production
 * story mounts several). Get it while rendering, keep it alive with
 * `retainPineLibrary` in an effect.
 */
export function sharedPineLibrary(quality: PineQuality, anisotropy = 8): PineLibrary {
  let entry = shared.get(quality);
  if (!entry) {
    entry = { lib: new PineLibrary(quality, anisotropy), refs: 0, timer: null };
    shared.set(quality, entry);
  }
  return entry.lib;
}

/**
 * Counts a user of a shared library; returns the release for the effect's
 * cleanup. The maps are disposed a moment after the last user leaves, so an
 * immediate remount (React strict mode, a fast route change) reuses them.
 */
export function retainPineLibrary(lib: PineLibrary): () => void {
  const entry = [...shared.values()].find((e) => e.lib === lib);
  if (!entry) return () => {};
  entry.refs++;
  if (entry.timer) {
    clearTimeout(entry.timer);
    entry.timer = null;
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    entry.refs--;
    if (entry.refs > 0) return;
    entry.timer = setTimeout(() => {
      if (entry.refs > 0) return;
      entry.lib.dispose();
      for (const [q, e] of shared) if (e === entry) shared.delete(q);
    }, 1500);
  };
}

/**
 * How much of the surrounding light reaches each kind of part in the assembled
 * pallet, as a 1 × 32 ramp from the bottom of its faces (v = 0) to the top. Only
 * indirect light is affected (`aoMap`); direct light has real shadows.
 */
const OPENNESS: Partial<Record<PartKind, [number, number]>> = {
  block: [0.72, 0.18],
  stringer: [0.72, 0.18],
  cross: [0.35, 0.35],
  bottom: [0.7, 0.7],
};
const aoCache = new Map<PartKind, THREE.DataTexture>();

/** Shared and tiny, so it is kept for the life of the page. */
export function occlusionMap(kind: PartKind): THREE.DataTexture | null {
  const range = OPENNESS[kind];
  if (!range) return null;
  let t = aoCache.get(kind);
  if (!t) {
    const n = 32;
    const px = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      const v = Math.round(255 * (range[0] + (range[1] - range[0]) * Math.pow(i / (n - 1), 2)));
      px.set([v, v, v, 255], i * 4);
    }
    t = new THREE.DataTexture(px, 1, n);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    aoCache.set(kind, t);
  }
  return t;
}

/** Wash per kind of part: blocks and stringers are heavier, older stock and read darker than the deck. */
export function timberTint(kind: PartKind, cutEnd: boolean) {
  if (kind === "block" || kind === "stringer") return cutEnd ? 0xb9a898 : 0xc6b6a6;
  return cutEnd ? 0xe6d9ca : 0xffffff;
}

/**
 * Bevelled board or block (long side on x). The narrow edges show a narrow strip
 * of the face texture at true scale instead of the whole board squeezed flat.
 */
export function timberGeometry(size: [number, number, number], segments: number) {
  const [x, y, z] = size;
  const geo = new RoundedBoxGeometry(x, y, z, segments, Math.min(0.0028, Math.min(x, y, z) / 5));
  const strip = Math.min(1, y / z);
  const uv = geo.attributes.uv;
  // Groups follow BoxGeometry: +x, -x, +y, -y, +z, -z.
  for (const g of geo.groups.slice(4)) {
    for (let i = g.start; i < g.start + g.count; i++) uv.setY(i, uv.getY(i) * strip + (1 - strip) * 0.5);
  }
  return geo;
}

/** Physically based wood material from a part's maps. Height and roughness come from the same packed texture. */
export function pineMaterial(maps: PineMaps, opts: { bump?: number; tint?: number; ao?: THREE.Texture | null } = {}) {
  return new THREE.MeshStandardMaterial({
    map: maps.map,
    bumpMap: maps.data,
    bumpScale: opts.bump ?? 0.9,
    roughnessMap: maps.data,
    roughness: 1,
    metalness: 0,
    aoMap: opts.ao ?? null,
    color: opts.tint ?? 0xffffff,
    envMapIntensity: 0.8,
  });
}
