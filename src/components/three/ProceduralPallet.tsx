"use client";

import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { WOOD, type PalletDesign, type PartKind } from "@/lib/pallet/model";
import { frontFaceLocal, palletParts, stampTargets, worldSize, LAYER_COUNT } from "@/lib/three/pallet-parts";
import { occlusionMap, pineMaterial, retainPineLibrary, sharedPineLibrary, timberGeometry, timberTint, type PineQuality } from "@/lib/three/pine-textures";
import { brandStampTexture, decalMaterial, htStampTexture, isHeatTreated, redrawMarks, STAMP_FONT } from "@/lib/three/pallet-decals";
import { galvanizedMaterial, nailDimpleGeometry, nailDimpleMaterial, nailHeadGeometry, nailJitter, NAIL_HEAD_HEIGHT } from "@/lib/three/pallet-hardware";
import { staggered, type StageMotion } from "./motion";

type Props = {
  design: PalletDesign;
  motion: RefObject<StageMotion>;
  /** Burn the design's brand text onto the front-centre block and, if heat treated, the ISPM-15 mark onto the front-right one. */
  stamp?: boolean;
  /** Tint every part of this kind in the brand orange (component legend), dim the rest slightly. */
  highlight?: PartKind | null;
  quality?: PineQuality;
  /** Technical view: flat faces with outlined edges instead of wood. */
  technical?: boolean;
};

/** Industrial orange, for highlights and callouts only. */
const HIGHLIGHT = new THREE.Color(0xc86432);
const NO_GLOW = new THREE.Color(0x000000);

const NAIL_DROP = 0.42;
const TOP_LAYER = LAYER_COUNT - 1;

function hash(n: number) {
  const x = Math.sin(n * 91.345 + 17.17) * 15731.743;
  return x - Math.floor(x);
}

/**
 * Parametric wooden pallet built from the Workshop geometry: one bevelled
 * mesh per board/block in per-part yellow pine PBR (its own grain, end grain
 * on the cut ends), the brand and ISPM-15 marks, and instanced galvanised nail
 * heads. Every part is its own mesh, so `motion` can scatter, lift (exploded
 * view) and re-assemble it. Geometry and materials are disposed whenever the
 * design changes and on unmount; the pine maps live in a shared, ref-counted
 * library.
 */
export function ProceduralPallet({ design, motion, stamp = true, highlight = null, quality = "medium", technical = false }: Props) {
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);
  const { parts, nails } = useMemo(() => palletParts(design), [design]);
  const woodHex = WOOD[design.wood].color;
  const anisotropy = useMemo(() => Math.min(8, gl.capabilities.getMaxAnisotropy()), [gl]);
  const pine = useMemo(() => sharedPineLibrary(quality, anisotropy), [quality, anisotropy]);
  useEffect(() => retainPineLibrary(pine), [pine]);
  useEffect(() => pine.onPaint(invalidate), [pine, invalidate]);

  const built = useMemo(() => {
    let boardSlot = 0;
    let blockSlot = 0;
    return parts.map((p, i) => {
      const geo = timberGeometry(p.size, 2);
      const ao = occlusionMap(p.kind);
      const isBlock = p.kind === "block";
      let face: THREE.MeshStandardMaterial;
      let end: THREE.MeshStandardMaterial;
      if (isBlock && design.blkMat === "pres") {
        face = pineMaterial(pine.chip(), { bump: 2, ao });
        end = face;
      } else {
        const maps = pine.face(woodHex, isBlock ? "block" : "board", isBlock ? blockSlot++ : boardSlot++);
        face = pineMaterial(maps, { tint: timberTint(p.kind, false), ao });
        end = pineMaterial(pine.end(woodHex, i), { bump: 1, tint: timberTint(p.kind, true), ao });
      }
      const mats = [...new Set([face, end])];
      const s = p.seed;
      const s2 = hash(s * 100);
      // Where this part floats before assembly: lifted, pushed out, gently tumbled.
      const scatter = {
        off: [(s - 0.5) * 1.0, 0.22 + s2 * 0.4 + p.layer * 0.1, (s2 - 0.5) * 0.8] as const,
        rot: [(s - 0.5) * 0.9, (s2 - 0.5) * 1.4, (hash(s2 * 50) - 0.5) * 0.8] as const,
      };
      // RoundedBoxGeometry keeps BoxGeometry's groups: the two cut ends (±x) first, then the long faces.
      return { part: p, geo, material: [end, end, face, face, face, face], mats, scatter };
    });
  }, [parts, pine, woodHex, design.blkMat]);

  // Flat materials and outlines for the technical view, made only when it is first opened.
  const drawing = useMemo(() => {
    if (!technical) return null;
    const fill = (color: number) => new THREE.MeshBasicMaterial({ color, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, toneMapped: false });
    return {
      plain: fill(0x253238),
      lit: fill(0x603723),
      line: new THREE.LineBasicMaterial({ color: 0xd0e0e0, toneMapped: false }),
      edges: parts.map((p) => {
        const box = new THREE.BoxGeometry(...p.size);
        const e = new THREE.EdgesGeometry(box);
        box.dispose();
        return e;
      }),
    };
  }, [technical, parts]);
  useEffect(
    () => () => {
      if (!drawing) return;
      drawing.plain.dispose();
      drawing.lit.dispose();
      drawing.line.dispose();
      drawing.edges.forEach((e) => e.dispose());
    },
    [drawing],
  );
  useEffect(
    () => () =>
      built.forEach((b) => {
        b.geo.dispose();
        b.mats.forEach((m) => m.dispose());
      }),
    [built],
  );

  // Where each part rests when `lay` = 1: piles by kind, boards lengthways along x, blocks in a grid.
  const piles = useMemo(() => {
    const rowZ: Record<string, number> = { top: -0.62, cross: -0.24, stringer: -0.24, bottom: 0.12, block: 0.5 };
    const heights: Record<string, number> = {};
    let blockIdx = 0;
    return built.map((b) => {
      const p = b.part;
      if (p.kind === "block") {
        const i = blockIdx++;
        return [((i % 5) - 2) * 0.2, p.size[1] / 2, rowZ.block + Math.floor(i / 5) * 0.18] as const;
      }
      const h = heights[p.kind] ?? 0;
      heights[p.kind] = h + p.size[1] + 0.002;
      return [0, h + p.size[1] / 2, rowZ[p.kind]] as const;
    });
  }, [built]);

  // Marks: brand on the front-centre block (or stringer), ISPM-15 on the front-right one.
  const targets = useMemo(() => stampTargets(parts), [parts]);
  const brandText = stamp ? design.stamp.trim() : "";
  const showHt = stamp && isHeatTreated(design.treat) && targets.ht >= 0;
  const brandMark = useMemo(() => {
    if (!brandText || targets.brand < 0) return null;
    const tex = brandStampTexture(brandText, anisotropy);
    return { tex, mat: decalMaterial(tex) };
  }, [brandText, targets.brand, anisotropy]);
  const htMark = useMemo(() => {
    if (!showHt) return null;
    const tex = htStampTexture(anisotropy);
    return { tex, mat: decalMaterial(tex) };
  }, [showHt, anisotropy]);
  useEffect(
    () => () => {
      brandMark?.tex.dispose();
      brandMark?.mat.dispose();
    },
    [brandMark],
  );
  useEffect(
    () => () => {
      htMark?.tex.dispose();
      htMark?.mat.dispose();
    },
    [htMark],
  );
  const rootRef = useRef<THREE.Group>(null);
  // The marks are drawn in Space Grotesk: repaint once it has loaded.
  useEffect(() => {
    if (!(brandMark || htMark) || !document.fonts || document.fonts.check(STAMP_FONT)) return;
    let live = true;
    document.fonts
      .load(STAMP_FONT)
      .then(() => {
        if (!live || !rootRef.current) return;
        redrawMarks(rootRef.current);
        invalidate();
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [brandMark, htMark, invalidate]);

  const nailGeo = useMemo(() => nailHeadGeometry(), []);
  const nailMat = useMemo(() => galvanizedMaterial(), []);
  const dimpleGeo = useMemo(() => nailDimpleGeometry(), []);
  const dimpleMat = useMemo(() => nailDimpleMaterial(), []);
  useEffect(
    () => () => {
      nailGeo.dispose();
      nailMat.dispose();
      dimpleGeo.dispose();
      dimpleMat.map?.dispose();
      dimpleMat.dispose();
    },
    [nailGeo, nailMat, dimpleGeo, dimpleMat],
  );
  const jitter = useMemo(() => nails.map((_, i) => nailJitter(i)), [nails]);

  const meshes = useRef<(THREE.Mesh | null)[]>([]);
  const htRef = useRef<THREE.Mesh>(null);
  const nailMesh = useRef<THREE.InstancedMesh>(null);
  const dimpleMesh = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  // A new highlight only needs one fresh frame; the materials are updated in it.
  useEffect(() => invalidate(), [highlight, technical, invalidate]);

  useFrame(() => {
    const m = motion.current;
    const htMesh = htRef.current;
    if (htMesh) (htMesh.material as THREE.Material).opacity = m.stamp;
    built.forEach((b, i) => {
      const mesh = meshes.current[i];
      if (!mesh) return;
      const p = b.part;
      const lit = highlight !== null && p.kind === highlight;
      const dim = highlight !== null && !lit;
      for (const mat of b.mats) {
        // Once the layers part, light reaches between them.
        mat.aoMapIntensity = 1 - Math.min(1, m.lift / 0.12);
        mat.emissive.copy(lit ? HIGHLIGHT : NO_GLOW);
        mat.emissiveIntensity = lit ? 0.55 : 0;
        mat.opacity = dim ? 0.38 : 1;
        if (mat.transparent !== dim) {
          mat.transparent = dim;
          mat.depthWrite = !dim;
          mat.needsUpdate = true;
        }
      }
      const k = m.scatter > 0 ? staggered(m.scatter, p.seed) : 0;
      const out = 1 + m.spread;
      const l = m.lay > 0 ? staggered(m.lay, p.layer / 3, 0.5) : 0;
      const pile = piles[i];
      const ax = p.pos[0] * out;
      const ay = p.pos[1] + p.layer * m.lift;
      const az = p.pos[2] * out;
      mesh.position.set(
        ax + (pile[0] - ax) * l + b.scatter.off[0] * k,
        ay + (pile[1] - ay) * l + b.scatter.off[1] * k,
        az + (pile[2] - az) * l + b.scatter.off[2] * k,
      );
      mesh.rotation.set(b.scatter.rot[0] * k, p.rotY * (1 - l) + b.scatter.rot[1] * k, b.scatter.rot[2] * k);
    });

    const inst = nailMesh.current;
    if (!inst) return;
    const out = 1 + m.spread;
    nails.forEach((n, i) => {
      const k = staggered(m.nails, i / Math.max(1, nails.length - 1), 0.8);
      const j = jitter[i];
      const dimples = dimpleMesh.current;
      if (dimples) {
        dummy.scale.setScalar(k < 0.999 || m.scatter > 0.001 || m.lay > 0.001 ? 0 : 1);
        dummy.position.set(n.pos[0] * out, n.pos[1] + TOP_LAYER * m.lift + 0.0002, n.pos[2] * out);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        dimples.setMatrixAt(i, dummy.matrix);
      }
      dummy.scale.setScalar(k <= 0.001 || m.scatter > 0.001 || m.lay > 0.001 ? 0 : 1);
      dummy.position.set(n.pos[0] * out, n.pos[1] + TOP_LAYER * m.lift - j.sink - NAIL_HEAD_HEIGHT * 0.25 + (1 - k) * NAIL_DROP, n.pos[2] * out);
      dummy.rotation.set(j.tilt, j.yaw, j.tilt * 0.6);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (dimpleMesh.current) dimpleMesh.current.instanceMatrix.needsUpdate = true;
  });

  /** Where the marks sit on their parts' front faces, and how big they are. */
  const placements = useMemo(() => {
    const place = (i: number, ox: number, wMax: number, aspect: number) => {
      if (i < 0) return null;
      const p = built[i].part;
      const ws = worldSize(p);
      const w = Math.min(wMax, ws[0] * 0.92, ws[1] * 0.86 * aspect);
      return { position: frontFaceLocal(p, ox), rotation: [0, -p.rotY, 0] as [number, number, number], args: [w, w / aspect] as [number, number] };
    };
    const htPart = targets.ht >= 0 ? built[targets.ht].part : null;
    // On a stringer the mark sits near the right end, clear of the brand in the middle.
    const htOffset = htPart?.kind === "stringer" ? worldSize(htPart)[0] / 2 - 0.14 : 0;
    return { brand: place(targets.brand, 0, 0.17, 1024 / 384), ht: place(targets.ht, htOffset, 0.135, 2) };
  }, [built, targets]);

  return (
    <group ref={rootRef}>
      {built.map((b, i) => {
        const p = b.part;
        return (
          <mesh
            key={p.id}
            ref={(el) => {
              meshes.current[i] = el;
            }}
            geometry={b.geo}
            material={drawing ? (highlight === p.kind ? drawing.lit : drawing.plain) : b.material}
            castShadow
            receiveShadow
          >
            {drawing && <lineSegments geometry={drawing.edges[i]} material={drawing.line} />}
            {!technical && brandMark && placements.brand && i === targets.brand && (
              <mesh position={placements.brand.position} rotation={placements.brand.rotation} material={brandMark.mat} renderOrder={2}>
                <planeGeometry args={placements.brand.args} />
              </mesh>
            )}
            {!technical && htMark && placements.ht && i === targets.ht && (
              <mesh ref={htRef} position={placements.ht.position} rotation={placements.ht.rotation} material={htMark.mat} renderOrder={2}>
                <planeGeometry args={placements.ht.args} />
              </mesh>
            )}
          </mesh>
        );
      })}
      {nails.length > 0 && (
        <group key={nails.length}>
          <instancedMesh ref={nailMesh} args={[nailGeo, nailMat, nails.length]} castShadow frustumCulled={false} />
          <instancedMesh ref={dimpleMesh} args={[dimpleGeo, dimpleMat, nails.length]} receiveShadow renderOrder={1} frustumCulled={false} />
        </group>
      )}
    </group>
  );
}
