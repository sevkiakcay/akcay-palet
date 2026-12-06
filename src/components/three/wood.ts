import * as THREE from "three";

/**
 * Procedural timber: canvas-painted plank faces with growth rings, fibre
 * streaks and the odd knot, grain running along u (texture x). One canvas per
 * tone; parts clone the texture (sharing the image) to get their own repeat
 * and offset so neighbouring boards don't look stamped.
 */

let seedState = 1;
const rnd = () => (seedState = (seedState * 16807) % 2147483647) / 2147483647;

function paintPlank(base: THREE.Color, seed: number) {
  seedState = seed;
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 256;
  const x = c.getContext("2d");
  if (!x) return c;
  const css = (col: THREE.Color, a = 1) =>
    `rgba(${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)},${a})`;

  const light = base.clone().offsetHSL(0, -0.02, 0.05);
  const dark = base.clone().offsetHSL(-0.01, 0.06, -0.2);
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, css(light));
  g.addColorStop(0.5, css(base));
  g.addColorStop(1, css(light));
  x.fillStyle = g;
  x.fillRect(0, 0, 1024, 256);

  // Growth rings: long, gently waving bands.
  for (let i = 0; i < 46; i++) {
    const y0 = rnd() * 256;
    const amp = 2 + rnd() * 7;
    const freq = 0.004 + rnd() * 0.006;
    const phase = rnd() * 6.28;
    x.strokeStyle = css(dark, 0.05 + rnd() * 0.16);
    x.lineWidth = 0.6 + rnd() * 2.6;
    x.beginPath();
    for (let k = 0; k <= 1024; k += 8) {
      const yy = y0 + Math.sin(k * freq + phase) * amp + Math.sin(k * freq * 3.1) * amp * 0.25;
      if (k === 0) x.moveTo(k, yy);
      else x.lineTo(k, yy);
    }
    x.stroke();
  }

  // Fine fibre streaks.
  for (let i = 0; i < 900; i++) {
    const px = rnd() * 1024;
    const py = rnd() * 256;
    x.fillStyle = rnd() > 0.5 ? css(dark, 0.06) : css(light, 0.08);
    x.fillRect(px, py, 6 + rnd() * 40, 0.6 + rnd() * 0.8);
  }

  // A knot or two, with rings bending around them.
  const knots = rnd() > 0.35 ? 1 + Math.floor(rnd() * 2) : 0;
  for (let k = 0; k < knots; k++) {
    const kx = 120 + rnd() * 780;
    const ky = 40 + rnd() * 176;
    const r = 7 + rnd() * 9;
    for (let ring = 5; ring >= 0; ring--) {
      x.strokeStyle = css(dark, 0.12 + (5 - ring) * 0.04);
      x.lineWidth = 1.2;
      x.beginPath();
      x.ellipse(kx, ky, r * 1.8 + ring * 6, r + ring * 3, 0, 0, Math.PI * 2);
      x.stroke();
    }
    x.fillStyle = css(dark.clone().offsetHSL(0, 0, -0.08), 0.75);
    x.beginPath();
    x.ellipse(kx, ky, r * 1.3, r * 0.75, 0, 0, Math.PI * 2);
    x.fill();
  }
  return c;
}

export type WoodSet = { textures: THREE.CanvasTexture[]; dispose: () => void };

/** Three tone variants of `hex`, slightly lighter/darker, for a natural mix of boards. */
export function createWoodSet(hex: number): WoodSet {
  // Pull saturation down a little: under warm studio light raw pine tones read orange on screen.
  const base = new THREE.Color(hex).offsetHSL(0, -0.18, 0.03);
  const textures = [-0.035, 0, 0.03].map((dl, i) => {
    const t = new THREE.CanvasTexture(paintPlank(base.clone().offsetHSL(0, 0, dl), 97 + i * 7919));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  });
  return { textures, dispose: () => textures.forEach((t) => t.dispose()) };
}

/** A part's own view of a tone texture: shares the image, own repeat/offset. Dispose it with the part. */
export function partTexture(src: THREE.Texture, lengthM: number, seed: number) {
  const t = src.clone();
  // One texture tile spans ~0.9 m of board, so long and short parts keep the same grain scale.
  t.repeat.set(Math.max(0.12, lengthM / 0.9), 1);
  t.offset.set(seed * 7.3, seed * 0.5);
  t.needsUpdate = true;
  return t;
}

/** Burnt-in brand mark for the front block/stringer face. */
export function stampTexture(text: string) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 192;
  const x = c.getContext("2d");
  if (x) {
    x.fillStyle = "rgba(28,18,10,0.82)";
    x.font = "700 78px 'Space Grotesk', 'Arial Narrow', Arial, sans-serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(text.slice(0, 24).toLocaleUpperCase("tr"), 256, 96, 480);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
