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
    color: 0xb4b8bc,
    metalness: 0.9,
    roughness: 0.4,
    envMapIntensity: 1.1,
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
