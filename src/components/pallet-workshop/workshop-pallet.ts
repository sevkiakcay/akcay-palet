import * as THREE from "three";
import { PAINT, WOOD, type PalletDesign } from "@/lib/pallet/model";
import { frontFaceLocal, palletParts, stampTargets, worldSize, type PalletPart, type PalletParts } from "@/lib/three/pallet-parts";
import { occlusionMap, pineMaterial, timberGeometry, timberTint, type PineLibrary } from "@/lib/three/pine-textures";
import { brandStampTexture, decalMaterial, isHeatTreated } from "@/lib/three/pallet-decals";
import { NAIL_HEAD_HEIGHT, nailJitter } from "@/lib/three/pallet-hardware";

export type BuiltPart = { part: PalletPart; mesh: THREE.Mesh; rest: THREE.Vector3 };

export type BuiltPallet = {
  group: THREE.Group;
  parts: BuiltPart[];
  nails: THREE.InstancedMesh | null;
  layout: PalletParts;
  /** World position of the ISPM-15 mark's centre, or null when the design isn't heat treated. */
  htAnchor: THREE.Vector3 | null;
  /** Seats nail i at `k` (0 = hovering above the deck, 1 = driven home). */
  setNail: (i: number, k: number) => void;
  dispose: () => void;
};

type Shared = {
  pine: PineLibrary;
  htTexture: THREE.Texture;
  nailGeometry: THREE.BufferGeometry;
  nailMaterial: THREE.Material;
  dimpleGeometry: THREE.BufferGeometry;
  dimpleMaterial: THREE.Material;
  anisotropy: number;
};

/** Height a nail hovers above its seat before it is driven. */
export const NAIL_HOVER = 0.05;

/**
 * Vanilla three.js pallet for the Pallet Workshop: bevelled boards and blocks
 * in per-part yellow pine PBR, end grain on the cut ends, the buyer's brand on
 * the front-centre block, the ISPM-15 mark on the front-right block (heat
 * treated designs only) and instanced galvanised nail heads on the top deck
 * joints. Shared textures and nail resources belong to the caller; everything
 * else is freed by `dispose()`.
 */
export function buildWorkshopPallet(d: PalletDesign, s: Shared): BuiltPallet {
  const layout = palletParts(d);
  const group = new THREE.Group();
  const own: { dispose: () => void }[] = [];
  const woodHex = WOOD[d.wood].color;
  const paint = PAINT[d.paint];
  let boardSlot = 0;
  let blockSlot = 0;

  const parts: BuiltPart[] = layout.parts.map((p, i) => {
    const support = p.kind === "block" || p.kind === "stringer";
    const isBlock = p.kind === "block";
    const geo = timberGeometry(p.size, 3);
    const ao = occlusionMap(p.kind);
    own.push(geo);

    let face: THREE.MeshStandardMaterial;
    let end: THREE.MeshStandardMaterial;
    if (isBlock && d.blkMat === "pres") {
      const chip = s.pine.chip();
      face = pineMaterial(chip, { bump: 2, ao });
      end = face;
    } else {
      const maps = s.pine.face(woodHex, isBlock ? "block" : "board", isBlock ? blockSlot++ : boardSlot++);
      // Blocks and stringers come from heavier stock and read a shade darker.
      face = pineMaterial(maps, { tint: timberTint(p.kind, false), ao });
      end = pineMaterial(s.pine.end(woodHex, i), { bump: 1, tint: timberTint(p.kind, true), ao });
    }
    if (paint !== null && support) {
      // Painted blocks: the paint hides the colour but the grain still shows through as relief.
      for (const m of new Set([face, end])) {
        m.map = null;
        m.color = new THREE.Color(paint);
        m.roughness = 0.62;
        m.roughnessMap = null;
      }
    }
    own.push(face);
    if (end !== face) own.push(end);
    // RoundedBoxGeometry keeps BoxGeometry's groups: +x, -x (the cut ends), then the four long faces.
    const mesh = new THREE.Mesh(geo, [end, end, face, face, face, face]);
    mesh.position.set(...p.pos);
    mesh.rotation.y = p.rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.kind = p.kind;
    group.add(mesh);
    return { part: p, mesh, rest: new THREE.Vector3(...p.pos) };
  });

  // Marks.
  const { brand, ht } = stampTargets(layout.parts);
  const decal = (target: number, tex: THREE.Texture, ox: number, wMax: number, aspect: number) => {
    const bp = parts[target];
    const ws = worldSize(bp.part);
    const w = Math.min(wMax, ws[0] * 0.88, ws[1] * 0.86 * aspect);
    const h = w / aspect;
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = decalMaterial(tex);
    own.push(geo, mat);
    const plane = new THREE.Mesh(geo, mat);
    plane.position.set(...frontFaceLocal(bp.part, ox));
    plane.rotation.y = -bp.part.rotY;
    plane.renderOrder = 2;
    bp.mesh.add(plane);
    return plane;
  };

  const brandText = (d.stamp || "").trim();
  if (brand >= 0 && brandText) {
    const tex = brandStampTexture(brandText, s.anisotropy);
    own.push(tex);
    decal(brand, tex, 0, 0.17, 1024 / 384);
  }

  let htAnchor: THREE.Vector3 | null = null;
  if (ht >= 0 && isHeatTreated(d.treat)) {
    const bp = parts[ht];
    // On a stringer the mark sits near the right end, clear of the brand in the middle.
    const ox = bp.part.kind === "stringer" ? worldSize(bp.part)[0] / 2 - 0.14 : 0;
    decal(ht, s.htTexture, ox, 0.135, 2);
    htAnchor = new THREE.Vector3(bp.part.pos[0] + ox, bp.part.pos[1], bp.part.pos[2] + worldSize(bp.part)[2] / 2);
  }

  // Nails.
  let nails: THREE.InstancedMesh | null = null;
  let dimples: THREE.InstancedMesh | null = null;
  const dummy = new THREE.Object3D();
  const seats = layout.nails.map((n, i) => {
    const j = nailJitter(i);
    return { pos: n.pos, ...j };
  });
  if (seats.length) {
    nails = new THREE.InstancedMesh(s.nailGeometry, s.nailMaterial, seats.length);
    nails.castShadow = true;
    nails.receiveShadow = true;
    dimples = new THREE.InstancedMesh(s.dimpleGeometry, s.dimpleMaterial, seats.length);
    dimples.receiveShadow = true;
    dimples.renderOrder = 1;
    nails.add(dimples);
    group.add(nails);
  }
  const setNail = (i: number, k: number) => {
    if (!nails || !dimples) return;
    const n = seats[i];
    // The mark appears as the nail seats.
    dummy.position.set(n.pos[0], n.pos[1] + 0.0002, n.pos[2]);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(k >= 1 ? 1 : 0);
    dummy.updateMatrix();
    dimples.setMatrixAt(i, dummy.matrix);
    dimples.instanceMatrix.needsUpdate = true;
    dummy.position.set(n.pos[0], n.pos[1] - n.sink - NAIL_HEAD_HEIGHT * 0.25 + (1 - k) * NAIL_HOVER, n.pos[2]);
    dummy.rotation.set(n.tilt, n.yaw, n.tilt * 0.6);
    dummy.scale.setScalar(k <= 0 ? 0 : 1);
    dummy.updateMatrix();
    nails.setMatrixAt(i, dummy.matrix);
    nails.instanceMatrix.needsUpdate = true;
  };
  seats.forEach((_, i) => setNail(i, 1));

  return {
    group,
    parts,
    nails,
    layout,
    htAnchor,
    setNail,
    dispose: () => {
      group.removeFromParent();
      nails?.dispose();
      dimples?.dispose();
      own.forEach((o) => o.dispose());
    },
  };
}
