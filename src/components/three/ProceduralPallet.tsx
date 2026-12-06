"use client";

import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { WOOD, type PalletDesign } from "@/lib/pallet/model";
import { palletParts, LAYER_COUNT } from "@/lib/three/pallet-parts";
import { staggered, type StageMotion } from "./motion";
import { createWoodSet, partTexture, stampTexture } from "./wood";

type Props = {
  design: PalletDesign;
  motion: RefObject<StageMotion>;
  /** Burn the design's stamp text onto the front-centre block/stringer. */
  stamp?: boolean;
};

const NAIL_RADIUS = 0.0045;
const NAIL_HEAD = 0.0018;
const NAIL_DROP = 0.42;
const TOP_LAYER = LAYER_COUNT - 1;

function hash(n: number) {
  const x = Math.sin(n * 91.345 + 17.17) * 15731.743;
  return x - Math.floor(x);
}

/**
 * Parametric wooden pallet built from the Workshop geometry: one bevelled,
 * wood-textured mesh per board/block plus instanced steel nail heads. Every
 * part is its own mesh, so `motion` can scatter, lift (exploded view) and
 * re-assemble it. Geometry, materials and textures are disposed whenever the
 * design changes and on unmount.
 */
export function ProceduralPallet({ design, motion, stamp = true }: Props) {
  const { parts, nails } = useMemo(() => palletParts(design), [design]);
  const woodHex = WOOD[design.wood].color;
  const woodSet = useMemo(() => createWoodSet(woodHex), [woodHex]);
  useEffect(() => () => woodSet.dispose(), [woodSet]);

  const built = useMemo(
    () =>
      parts.map((p) => {
        const radius = Math.min(0.004, Math.min(...p.size) / 4);
        const geo = new RoundedBoxGeometry(p.size[0], p.size[1], p.size[2], 2, radius);
        const tex = partTexture(woodSet.textures[Math.floor(p.seed * 3) % 3], p.size[0], p.seed);
        const support = p.kind === "block" || p.kind === "stringer";
        const mat = new THREE.MeshStandardMaterial({
          map: tex,
          bumpMap: tex,
          bumpScale: 1.2,
          roughness: 0.8,
          metalness: 0,
          // Blocks and stringers are cut from heavier stock and read a touch darker.
          color: support ? 0xe6d6c4 : 0xffffff,
        });
        const s = p.seed;
        const s2 = hash(s * 100);
        // Where this part floats before assembly: lifted, pushed out, gently tumbled.
        const scatter = {
          off: [(s - 0.5) * 1.0, 0.22 + s2 * 0.4 + p.layer * 0.1, (s2 - 0.5) * 0.8] as const,
          rot: [(s - 0.5) * 0.9, (s2 - 0.5) * 1.4, (hash(s2 * 50) - 0.5) * 0.8] as const,
        };
        return { part: p, geo, mat, tex, scatter };
      }),
    [parts, woodSet],
  );
  useEffect(
    () => () =>
      built.forEach((b) => {
        b.geo.dispose();
        b.mat.dispose();
        b.tex.dispose();
      }),
    [built],
  );

  // Brand stamp on the front face of the front-centre block (or stringer).
  const stampIndex = useMemo(() => {
    if (!stamp || !design.stamp.trim()) return -1;
    let best = -1;
    built.forEach((b, i) => {
      const p = b.part;
      if (p.kind !== "block" && p.kind !== "stringer") return;
      if (Math.abs(p.pos[0]) > 0.05) return;
      if (best < 0 || p.pos[2] > built[best].part.pos[2]) best = i;
    });
    return best;
  }, [built, stamp, design.stamp]);
  const stampTex = useMemo(() => (stampIndex >= 0 ? stampTexture(design.stamp) : null), [stampIndex, design.stamp]);
  useEffect(() => () => stampTex?.dispose(), [stampTex]);

  const nailGeo = useMemo(() => new THREE.CylinderGeometry(NAIL_RADIUS, NAIL_RADIUS * 0.92, NAIL_HEAD, 14), []);
  const nailMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: 0x9a9da1, metalness: 0.75, roughness: 0.32 }),
    [],
  );
  useEffect(
    () => () => {
      nailGeo.dispose();
      nailMat.dispose();
    },
    [nailGeo, nailMat],
  );

  const meshes = useRef<(THREE.Mesh | null)[]>([]);
  const nailMesh = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame(() => {
    const m = motion.current;
    built.forEach((b, i) => {
      const mesh = meshes.current[i];
      if (!mesh) return;
      const p = b.part;
      const k = m.scatter > 0 ? staggered(m.scatter, p.seed) : 0;
      const out = 1 + m.spread;
      mesh.position.set(
        p.pos[0] * out + b.scatter.off[0] * k,
        p.pos[1] + p.layer * m.lift + b.scatter.off[1] * k,
        p.pos[2] * out + b.scatter.off[2] * k,
      );
      mesh.rotation.set(b.scatter.rot[0] * k, p.rotY + b.scatter.rot[1] * k, b.scatter.rot[2] * k);
    });

    const inst = nailMesh.current;
    if (!inst) return;
    const out = 1 + m.spread;
    nails.forEach((n, i) => {
      const k = staggered(m.nails, i / Math.max(1, nails.length - 1), 0.8);
      if (k <= 0.001 || m.scatter > 0.001) dummy.scale.setScalar(0);
      else dummy.scale.setScalar(1);
      dummy.position.set(n.pos[0] * out, n.pos[1] + TOP_LAYER * m.lift + NAIL_HEAD / 2 + (1 - k) * NAIL_DROP, n.pos[2] * out);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      {built.map((b, i) => {
        const p = b.part;
        const isStamp = i === stampIndex && stampTex;
        // World-facing extents of the part (its long side may be turned onto z).
        const wx = p.rotY ? p.size[2] : p.size[0];
        const wz = p.rotY ? p.size[0] : p.size[2];
        const sw = Math.min(wx * 0.86, 0.17);
        const sh = Math.min(p.size[1] * 0.62, sw * 0.375);
        // Front face (+z in world) expressed in the part's own, possibly turned, frame.
        const off = wz / 2 + 0.0007;
        const local: [number, number, number] = p.rotY ? [-off, 0, 0] : [0, 0, off];
        return (
          <mesh
            key={p.id}
            ref={(el) => {
              meshes.current[i] = el;
            }}
            geometry={b.geo}
            material={b.mat}
            castShadow
            receiveShadow
          >
            {isStamp && (
              <mesh position={local} rotation={[0, -p.rotY, 0]}>
                <planeGeometry args={[sw, sh]} />
                <meshStandardMaterial map={stampTex} transparent depthWrite={false} roughness={0.9} />
              </mesh>
            )}
          </mesh>
        );
      })}
      {nails.length > 0 && (
        <instancedMesh key={nails.length} ref={nailMesh} args={[nailGeo, nailMat, nails.length]} castShadow />
      )}
    </group>
  );
}
