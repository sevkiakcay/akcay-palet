"use client";

import { useMemo, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import type * as THREE from "three";
import { LAYER } from "@/lib/three/pallet-parts";
import type { PartKind } from "@/lib/pallet/model";
import type { StageMotion } from "./motion";

const PART_NAME = /^(top|cross|block|stringer|bottom)/i;

/**
 * A real pallet model (see `MEDIA.palletModel`). Meshes named after their part
 * kind follow the same exploded-view lift and spread as the procedural pallet;
 * the scattered assembly intro is procedural-only.
 */
export default function GltfPallet({ url, motion }: { url: string; motion: RefObject<StageMotion> }) {
  const { scene } = useGLTF(url);
  const root = useMemo(() => scene.clone(true), [scene]);
  const parts = useMemo(() => {
    const out: { node: THREE.Object3D; layer: number; base: THREE.Vector3 }[] = [];
    root.traverse((node) => {
      const kind = PART_NAME.exec(node.name)?.[1]?.toLowerCase() as PartKind | undefined;
      if (!kind) return;
      node.castShadow = true;
      node.receiveShadow = true;
      out.push({ node, layer: LAYER[kind], base: node.position.clone() });
    });
    return out;
  }, [root]);

  useFrame(() => {
    const m = motion.current;
    const k = 1 + m.spread;
    for (const p of parts) p.node.position.set(p.base.x * k, p.base.y + p.layer * m.lift, p.base.z * k);
  });

  return <primitive object={root} />;
}
