import * as THREE from "three";

/**
 * ISPM-15 heat-treatment mark of Akçay Palet. The registration number was
 * confirmed by the owner against the permit on 2026-12-25 (see
 * docs/media/README.md). Do not change it, and only show the mark on pallets
 * whose design is heat treated (`treat` = "ht" or "htkd").
 */
export const HT_MARK = { country: "TR", producer: "45-1750", treatment: "HT" } as const;
export const HT_CODE = `${HT_MARK.country}-${HT_MARK.producer}`;

export function isHeatTreated(treat: string) {
  return treat === "ht" || treat === "htkd";
}

/** Burnt-ink colour of a branding iron / stamp on pine. */
const INK = "rgba(34, 22, 14, 0.92)";

/** Wheat ear of the IPPC symbol: a stem with alternating grains and one at the tip. */
function wheat(x: CanvasRenderingContext2D, cx: number, top: number, bottom: number) {
  const h = bottom - top;
  x.save();
  x.lineCap = "round";
  x.lineWidth = h * 0.035;
  x.beginPath();
  x.moveTo(cx, bottom);
  x.lineTo(cx, top + h * 0.12);
  x.stroke();
  const grain = (gx: number, gy: number, angle: number, len: number) => {
    x.save();
    x.translate(gx, gy);
    x.rotate(angle);
    x.beginPath();
    x.ellipse(0, -len / 2, len * 0.22, len / 2, 0, 0, Math.PI * 2);
    x.fill();
    x.restore();
  };
  const rows = 5;
  for (let i = 0; i < rows; i++) {
    const gy = top + h * (0.2 + i * 0.13);
    const len = h * (0.2 - i * 0.008);
    grain(cx - h * 0.02, gy + len * 0.4, -0.55, len);
    grain(cx + h * 0.02, gy + len * 0.4, 0.55, len);
  }
  grain(cx, top + h * 0.2, 0, h * 0.2);
  x.restore();
}

/** Tiny ink voids so the mark reads as stamped, not printed. Seeded: the same mark every time. */
function inkTexture(x: CanvasRenderingContext2D, w: number, h: number) {
  let s = 1234567;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  x.save();
  x.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 900; i++) {
    x.fillStyle = `rgba(0,0,0,${0.15 + rnd() * 0.5})`;
    const r = 0.6 + rnd() * 1.8;
    x.beginPath();
    x.arc(rnd() * w, rnd() * h, r, 0, Math.PI * 2);
    x.fill();
  }
  x.restore();
}

/**
 * Wraps a canvas painter in a texture. `texture.userData.redraw()` paints it
 * again in place, e.g. once the web font has loaded, without rebuilding meshes.
 */
function painted(w: number, h: number, paint: (x: CanvasRenderingContext2D) => void, anisotropy: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const draw = () => {
    const x = c.getContext("2d");
    if (!x) return;
    x.clearRect(0, 0, w, h);
    paint(x);
  };
  draw();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.userData.redraw = () => {
    draw();
    t.needsUpdate = true;
  };
  return t;
}

/** Repaints every mark texture used under `root` (after the stamp font has loaded). */
export function redrawMarks(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    for (const mat of ([] as THREE.Material[]).concat(m ?? [])) {
      const map = (mat as THREE.MeshStandardMaterial).map;
      const redraw = map?.userData.redraw as (() => void) | undefined;
      redraw?.();
    }
  });
}

/** Font used by the marks; callers can wait for it before the first close-up. */
export const STAMP_FONT = "700 100px 'Space Grotesk'";

/**
 * The ISPM-15 mark in its standard layout, drawn at 2048 × 1024 so it stays
 * crisp in the close-up: IPPC wheat ear on the left, divider, then the
 * country-producer number and the treatment code.
 */
export function htStampTexture(anisotropy = 8) {
  const W = 2048;
  const H = 1024;
  return painted(
    W,
    H,
    (x) => {
      x.strokeStyle = INK;
      x.fillStyle = INK;
      const m = 56;
      x.lineWidth = 34;
      x.lineJoin = "round";
      x.beginPath();
      x.roundRect(m, m, W - 2 * m, H - 2 * m, 46);
      x.stroke();
      const split = 640;
      x.beginPath();
      x.moveTo(split, m);
      x.lineTo(split, H - m);
      x.stroke();
      wheat(x, (m + split) / 2, m + 90, H - m - 220);
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.font = "700 132px 'Space Grotesk', 'Arial Narrow', Arial, sans-serif";
      x.fillText("IPPC", (m + split) / 2, H - m - 120);
      const right = (split + W - m) / 2;
      x.font = "700 250px 'Space Grotesk', 'Arial Narrow', Arial, sans-serif";
      x.fillText(HT_CODE, right, H * 0.37, W - split - 2 * m - 60);
      x.font = "700 300px 'Space Grotesk', 'Arial Narrow', Arial, sans-serif";
      x.fillText(HT_MARK.treatment, right, H * 0.7);
      inkTexture(x, W, H);
    },
    anisotropy,
  );
}

/** The buyer's own brand text (the design's `stamp` field), burnt in. */
export function brandStampTexture(text: string, anisotropy = 8) {
  const label = text.slice(0, 24).toLocaleUpperCase("tr");
  return painted(
    1024,
    384,
    (x) => {
      x.fillStyle = INK;
      x.font = "700 156px 'Space Grotesk', 'Arial Narrow', Arial, sans-serif";
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillText(label, 512, 192, 960);
      inkTexture(x, 1024, 384);
    },
    anisotropy,
  );
}

/** Material for a decal plane lying on a wood face: no z-fighting, takes the scene light like the wood. */
export function decalMaterial(map: THREE.Texture) {
  return new THREE.MeshStandardMaterial({
    map,
    transparent: true,
    depthWrite: false,
    roughness: 0.92,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
}
