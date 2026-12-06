"use client";

import { lazy, Suspense, type RefObject } from "react";
import type { PalletDesign } from "@/lib/pallet/model";
import { MEDIA } from "@/lib/three/media-manifest";
import type { StageMotion } from "./motion";
import { ProceduralPallet } from "./ProceduralPallet";

// Only fetched when a model is configured, so the GLTF loader stays out of the default bundle.
const GltfPallet = lazy(() => import("./GltfPallet"));

type Props = { design: PalletDesign; motion: RefObject<StageMotion>; stamp?: boolean };

/**
 * The pallet a scene shows: the configured `.glb` when there is one and the
 * design is the standard one it depicts, otherwise the procedural model (which
 * also stands in while the file loads).
 */
export function PalletModel({ design, motion, stamp, preferModel = false }: Props & { preferModel?: boolean }) {
  const procedural = <ProceduralPallet design={design} motion={motion} stamp={stamp} />;
  if (!preferModel || !MEDIA.palletModel) return procedural;
  return (
    <Suspense fallback={procedural}>
      <GltfPallet asset={MEDIA.palletModel} motion={motion} />
    </Suspense>
  );
}
