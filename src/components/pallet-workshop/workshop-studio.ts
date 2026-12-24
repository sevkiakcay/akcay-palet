import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/** Matte graphite studio floor. */
export const STUDIO_FLOOR = 0x161616;
/** Warm ivory of the fill light (matches the site's `ivory`). */
const IVORY = 0xf1efe9;

export type Studio = {
  /** Resize the soft contact shadow to the pallet's footprint (metres). */
  setFootprint: (L: number, W: number) => void;
  dispose: () => void;
};

function concreteTexture() {
  const n = 512;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const x = c.getContext("2d");
  if (x) {
    x.fillStyle = "#161616";
    x.fillRect(0, 0, n, n);
    let s = 4242;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    // Broad trowel mottling, then fine aggregate.
    for (let i = 0; i < 90; i++) {
      const r = 30 + rnd() * 90;
      const g = x.createRadialGradient(0, 0, 0, 0, 0, r);
      const v = rnd() > 0.5 ? 255 : 0;
      g.addColorStop(0, `rgba(${v},${v},${v},${0.012 + rnd() * 0.02})`);
      g.addColorStop(1, `rgba(${v},${v},${v},0)`);
      const px = rnd() * n;
      const py = rnd() * n;
      x.fillStyle = g;
      // Repeat across the edges so the tiles join without a seam.
      for (const ox of [-n, 0, n]) {
        for (const oy of [-n, 0, n]) {
          x.save();
          x.translate(px + ox, py + oy);
          x.fillRect(-r, -r, r * 2, r * 2);
          x.restore();
        }
      }
    }
    for (let i = 0; i < 5000; i++) {
      const v = 30 + rnd() * 40;
      x.fillStyle = `rgba(${v},${v},${v},${0.18 + rnd() * 0.25})`;
      x.fillRect(rnd() * n, rnd() * n, 1, 1);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 6);
  t.anisotropy = 4;
  return t;
}

/** Soft radial falloff, for the contact shadow under the pallet. */
function contactTexture() {
  const n = 256;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const x = c.getContext("2d");
  if (x) {
    const g = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    g.addColorStop(0, "rgba(0,0,0,1)");
    g.addColorStop(0.55, "rgba(0,0,0,0.55)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, n, n);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Neo-industrial product studio: neutral tone mapping (true wood colour), a soft
 * RoomEnvironment reflection (industrial daylight), and a three-point rig —
 * warm daylight key casting soft shadows, cool rim for edge separation on the
 * pine, warm ivory fill — over a matte graphite concrete floor with a soft
 * contact shadow under the pallet.
 */
export function createStudio(renderer: THREE.WebGLRenderer, scene: THREE.Scene): Studio {
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.84;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  // PCFSoftShadowMap was removed in three r186; PCFShadowMap now filters softly and honours `shadow.radius`.
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  pmrem.dispose();
  scene.environment = env;
  scene.environmentIntensity = 0.32;
  scene.background = new THREE.Color(STUDIO_FLOOR);
  scene.fog = new THREE.Fog(STUDIO_FLOOR, 4.5, 11);

  const hemi = new THREE.HemisphereLight(IVORY, STUDIO_FLOOR, 0.22);
  const key = new THREE.DirectionalLight(0xffefd8, 2.9);
  key.position.set(2.3, 3.4, 2.1);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 5;
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.012;
  Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6, near: 0.5, far: 9 });
  const rim = new THREE.DirectionalLight(0xb9d3ff, 2.1);
  rim.position.set(-2.4, 1.7, -2.7);
  const fill = new THREE.DirectionalLight(IVORY, 0.65);
  fill.position.set(-2.3, 0.9, 2.1);
  scene.add(hemi, key, rim, fill);

  const floorTex = concreteTexture();
  const floorGeo = new THREE.PlaneGeometry(24, 24);
  // Lambert: no specular, so the cool rim light can't turn the graphite into a blue-grey sheen at low angles.
  const floorMat = new THREE.MeshLambertMaterial({ map: floorTex, envMapIntensity: 0.25 });
  // Lifted so the lit floor reads as graphite on screen after tone mapping, not as pure black.
  floorMat.color.setScalar(2.4);
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const contactTex = contactTexture();
  const contactGeo = new THREE.PlaneGeometry(1, 1);
  const contactMat = new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, opacity: 0.62, depthWrite: false, fog: false });
  const contact = new THREE.Mesh(contactGeo, contactMat);
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.0008;
  contact.renderOrder = 1;
  scene.add(contact);

  return {
    setFootprint: (L, W) => contact.scale.set(L * 1.32, W * 1.42, 1),
    dispose: () => {
      scene.remove(hemi, key, rim, fill, floor, contact);
      key.shadow.map?.dispose();
      env.dispose();
      floorTex.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      contactTex.dispose();
      contactGeo.dispose();
      contactMat.dispose();
      scene.environment = null;
    },
  };
}
