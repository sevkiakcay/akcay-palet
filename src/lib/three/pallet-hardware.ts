import * as THREE from "three";

/** Pallet nail head: about 7 mm across, slightly domed, as driven by a coil nailer. */
export const NAIL_HEAD_RADIUS = 0.0036;
export const NAIL_HEAD_HEIGHT = 0.0011;

/** Domed head with a narrow flat rim, turned on a lathe. Its base sits at y = 0. */
export function nailHeadGeometry() {
  const r = NAIL_HEAD_RADIUS;
  const h = NAIL_HEAD_HEIGHT;
  // From the rim up to the centre: LatheGeometry faces outwards only for a profile that runs bottom to top.
  const profile = [
    new THREE.Vector2(r, 0),
    new THREE.Vector2(r, h * 0.2),
    new THREE.Vector2(r * 0.88, h * 0.55),
    new THREE.Vector2(r * 0.65, h * 0.85),
    new THREE.Vector2(r * 0.35, h * 0.97),
    new THREE.Vector2(0, h),
  ];
  return new THREE.LatheGeometry(profile, 20);
}

/**
 * Hot-dip galvanised steel: light zinc grey, metallic, with a matte spangle
 * that keeps the reflection of the studio environment soft.
 */
export function galvanizedMaterial() {
  return new THREE.MeshStandardMaterial({
    color: 0x8f9294,
    metalness: 0.85,
    roughness: 0.48,
    envMapIntensity: 1.1,
  });
}

/** Radius of the bruised, shaded wood around a driven head. */
export const NAIL_DIMPLE_RADIUS = 0.0074;

/** Flat disc for the dimple, lying on the deck (y up). */
export function nailDimpleGeometry() {
  return new THREE.CircleGeometry(NAIL_DIMPLE_RADIUS, 20).rotateX(-Math.PI / 2);
}

/** The dimple a nail gun leaves: dark at the head, fading into the board. Dispose its map with it. */
export function nailDimpleMaterial() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d");
  if (x) {
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(40,22,10,0.95)");
    g.addColorStop(0.55, "rgba(40,22,10,0.85)");
    g.addColorStop(0.72, "rgba(58,33,15,0.32)");
    g.addColorStop(1, "rgba(58,33,15,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map,
    transparent: true,
    depthWrite: false,
    roughness: 1,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

/** Deterministic small yaw and tilt per nail, so the heads don't line up like printed dots. */
export function nailJitter(i: number) {
  const a = Math.sin(i * 12.9898) * 43758.5453;
  const b = Math.sin(i * 78.233) * 12345.6789;
  const fa = a - Math.floor(a);
  const fb = b - Math.floor(b);
  return { yaw: fa * Math.PI * 2, tilt: (fb - 0.5) * 0.08, sink: fb * 0.0004 };
}
