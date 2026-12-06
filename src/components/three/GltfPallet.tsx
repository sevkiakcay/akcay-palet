"use client";

import { useMemo, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import type * as THREE from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import type { ModelAsset } from "@/lib/three/media-manifest";
import { LAYER } from "@/lib/three/pallet-parts";
import type { PartKind } from "@/lib/pallet/model";
import type { StageMotion } from "./motion";

type GltfLoader = Parameters<NonNullable<Parameters<typeof useGLTF>[3]>>[0];

const PART_NAME = /^(top|cross|block|stringer|bottom)/i;

/**
 * A real pallet model (see `MEDIA.palletModel`). Meshes named after their part
 * kind follow the same exploded-view lift and spread as the procedural pallet;
 * the scattered assembly intro is procedural-only.
 */
export default function GltfPallet({ asset, motion }: { asset: ModelAsset; motion: RefObject<StageMotion> }) {
  const gl = useThree((s) => s.gl);
  // Decoders are self-hosted (npm run sync:decoders), so no CDN request is made.
  const extend = useMemo(
    () =>
      asset.ktx2
        ? (loader: GltfLoader) => {
            // drei's loader is three-stdlib's copy of GLTFLoader; three's own KTX2Loader is the one kept in step
            // with the transcoder copied from `three`, and it has the same interface.
            const ktx2 = new KTX2Loader().setTranscoderPath("/basis/").detectSupport(gl);
            loader.setKTX2Loader(ktx2 as unknown as Parameters<GltfLoader["setKTX2Loader"]>[0]);
          }
        : undefined,
    [asset.ktx2, gl],
  );
  const { scene } = useGLTF(asset.url, asset.draco ? "/draco/" : false, false, extend);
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
