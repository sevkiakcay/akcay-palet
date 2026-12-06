"use client";

import { useCallback, useEffect, useMemo, useRef, type ReactNode, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { BASE, WOOD } from "@/lib/pallet/model";
import { palletParts } from "@/lib/three/pallet-parts";
import { DimensionLines } from "./DimensionLines";
import { clamp01, createMotion, smooth, type StageMotion } from "./motion";
import { ProceduralPallet } from "./ProceduralPallet";
import Stage3D from "./Stage3D";
import { StudioLights } from "./StudioLights";
import { createWoodSet, partTexture } from "./wood";

/** Scroll position through the story: 0..6, one unit per chapter. */
export type StoryProgress = { t: number };

type Props = {
  progress: RefObject<StoryProgress>;
  /** Plain prop (not `ref`) so it survives `next/dynamic`: the section calls it after writing `progress`. */
  invalidateRef: RefObject<(() => void) | null>;
  /** Saw blade and drifting dust/heat particles animate on their own; off for reduced motion. */
  ambient: boolean;
  label: string;
  onReady: () => void;
  onContextLost: () => void;
};

const DESIGN = BASE;
const SIZE = palletParts(DESIGN).size;
const STACK = 3;

/** Phase of `t` inside [a, b] as 0..1 (eased). */
const phase = (t: number, a: number, b: number) => smooth((t - a) / (b - a));

// Camera stations, one per chapter, blended as the story scrolls.
const STATIONS: { pos: THREE.Vector3; target: THREE.Vector3 }[] = [
  { pos: new THREE.Vector3(1.55, 1.05, 2.45), target: new THREE.Vector3(-0.35, 0.14, -0.1) },
  { pos: new THREE.Vector3(1.5, 1.65, 1.85), target: new THREE.Vector3(0.18, 0.04, -0.1) },
  { pos: new THREE.Vector3(1.85, 1.05, 2.05), target: new THREE.Vector3(0, 0.1, 0) },
  { pos: new THREE.Vector3(1.55, 0.7, 1.85), target: new THREE.Vector3(0, 0.12, 0) },
  { pos: new THREE.Vector3(0.25, 2.25, 1.35), target: new THREE.Vector3(0, 0.05, 0) },
  { pos: new THREE.Vector3(2.35, 1.3, 2.55), target: new THREE.Vector3(0, 0.3, 0) },
];

function Director({ progress, invalidateRef, setPose }: { progress: RefObject<StoryProgress>; invalidateRef: Props["invalidateRef"]; setPose: (p: Partial<StageMotion>) => void }) {
  const invalidate = useThree((s) => s.invalidate);
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));
  const pos = useMemo(() => new THREE.Vector3(), []);
  const target = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    invalidateRef.current = invalidate;
    return () => {
      invalidateRef.current = null;
    };
  }, [invalidate, invalidateRef]);

  useFrame(({ camera }) => {
    const t = THREE.MathUtils.clamp(progress.current.t, 0, 5.999);
    // Hold each station through the middle of its chapter, travel across the boundaries.
    const i = Math.min(STATIONS.length - 1, Math.floor(t));
    const f = smooth((t - i - 0.55) / 0.45);
    const a = STATIONS[i];
    const b = STATIONS[Math.min(STATIONS.length - 1, i + 1)];
    pos.lerpVectors(a.pos, b.pos, f);
    target.lerpVectors(a.target, b.target, f);
    // Narrow stages (phones) need the camera further back.
    const back = Math.max(1, 1.25 / aspect);
    camera.position.copy(target).addScaledVector(pos.sub(target), back);
    camera.lookAt(target);

    // Pallet state: piles while cutting, then up, together and nailed during assembly.
    const asm = phase(t, 2.05, 2.85);
    setPose({ lay: 1 - asm, lift: Math.sin(Math.PI * asm) * 0.22, nails: phase(t, 2.7, 3.05) });
  });
  return null;
}

/** Chapter 1: a stickered stack of sawn timber that slides away as cutting begins. */
function TimberStack({ progress }: { progress: RefObject<StoryProgress> }) {
  const group = useRef<THREE.Group>(null);
  const woodSet = useMemo(() => createWoodSet(WOOD.cam.color), []);
  const boards = useMemo(() => {
    const out: { pos: [number, number, number]; tex: THREE.Texture; seed: number }[] = [];
    let n = 0;
    for (let layer = 0; layer < 4; layer++) {
      for (let col = 0; col < 6; col++) {
        const seed = ((n * 0.6180339887) % 1 + 1) % 1;
        out.push({
          pos: [0, 0.05 + layer * 0.07 + 0.0225, (col - 2.5) * 0.17],
          tex: partTexture(woodSet.textures[n % 3], 2.2, seed),
          seed,
        });
        n++;
      }
    }
    return out;
  }, [woodSet]);
  const boardGeo = useMemo(() => new THREE.BoxGeometry(2.2, 0.045, 0.15), []);
  const stickerGeo = useMemo(() => new THREE.BoxGeometry(0.04, 0.025, 1.05), []);
  const stickerMat = useMemo(() => new THREE.MeshStandardMaterial({ color: 0x3a2c20, roughness: 0.9 }), []);
  const mats = useMemo(() => boards.map((b) => new THREE.MeshStandardMaterial({ map: b.tex, bumpMap: b.tex, bumpScale: 1.2, roughness: 0.85 })), [boards]);
  useEffect(
    () => () => {
      woodSet.dispose();
      boards.forEach((b) => b.tex.dispose());
      mats.forEach((m) => m.dispose());
      boardGeo.dispose();
      stickerGeo.dispose();
      stickerMat.dispose();
    },
    [woodSet, boards, mats, boardGeo, stickerGeo, stickerMat],
  );

  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const out = phase(progress.current.t, 0.75, 1.5);
    g.visible = out < 0.999;
    g.position.set(-0.35 - out * 2.4, 0, -0.1);
  });

  return (
    <group ref={group}>
      {boards.map((b, i) => (
        <mesh key={i} geometry={boardGeo} material={mats[i]} position={b.pos} castShadow receiveShadow />
      ))}
      {[0, 1, 2, 3].flatMap((layer) =>
        [-0.9, -0.3, 0.3, 0.9].map((x) => (
          <mesh key={`${layer}-${x}`} geometry={stickerGeo} material={stickerMat} position={[x, 0.0125 + layer * 0.07, 0]} castShadow />
        )),
      )}
    </group>
  );
}

/** Chapter 2: circular saw beside the piles, throwing sawdust while cutting is on screen. */
function Saw({ progress, ambient }: { progress: RefObject<StoryProgress>; ambient: boolean }) {
  const group = useRef<THREE.Group>(null);
  const blade = useRef<THREE.Mesh>(null);
  const dust = useRef<THREE.Points>(null);
  const COUNT = 140;
  const seeds = useMemo(() => Float32Array.from({ length: COUNT * 3 }, (_, i) => ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1), []);
  const dustGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3));
    return g;
  }, []);
  useEffect(() => () => dustGeo.dispose(), [dustGeo]);

  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    const t = progress.current.t;
    const on = phase(t, 0.85, 1.2) * (1 - phase(t, 1.85, 2.2));
    g.visible = on > 0.01;
    g.position.y = (1 - on) * -0.4;
    if (!g.visible) return;
    const time = ambient ? clock.elapsedTime : 0;
    if (blade.current) blade.current.rotation.y = -time * 14;
    const attr = dustGeo.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < COUNT; i++) {
      const life = ambient ? (time * 0.6 + seeds[i * 3]) % 1 : seeds[i * 3];
      const ang = seeds[i * 3 + 1] * Math.PI - Math.PI / 2;
      const speed = 0.35 + seeds[i * 3 + 2] * 0.5;
      attr.setXYZ(i, Math.cos(ang) * speed * life * 0.6 - 0.05, 0.06 + life * 0.28 - life * life * 0.32, Math.sin(ang) * speed * life * 0.5);
    }
    attr.needsUpdate = true;
    if (dust.current) (dust.current.material as THREE.PointsMaterial).opacity = 0.75 * on;
  });

  return (
    <group ref={group} position={[0.92, 0, -0.66]}>
      <mesh ref={blade} position={[0, 0.06, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.16, 0.16, 0.004, 48]} />
        <meshStandardMaterial color={0xb8bcc2} metalness={0.85} roughness={0.28} />
      </mesh>
      <mesh position={[0, 0.03, 0]} receiveShadow castShadow>
        <boxGeometry args={[0.5, 0.06, 0.5]} />
        <meshStandardMaterial color={0x2a2a2a} roughness={0.7} metalness={0.3} />
      </mesh>
      <points ref={dust} geometry={dustGeo}>
        <pointsMaterial color={0xe8cfa2} size={0.012} transparent opacity={0} depthWrite={false} />
      </points>
    </group>
  );
}

/** Chapter 4: kiln frame and warm glow around the assembled pallet, with heat rising. */
function Kiln({ progress, ambient }: { progress: RefObject<StoryProgress>; ambient: boolean }) {
  const frame = useRef<THREE.LineSegments>(null);
  const glow = useRef<THREE.PointLight>(null);
  const heat = useRef<THREE.Points>(null);
  const COUNT = 90;
  const frameGeo = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(SIZE.L + 0.3, 0.55, SIZE.W + 0.3)), []);
  const heatGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3));
    return g;
  }, []);
  useEffect(
    () => () => {
      frameGeo.dispose();
      heatGeo.dispose();
    },
    [frameGeo, heatGeo],
  );

  useFrame(({ clock }) => {
    const t = progress.current.t;
    const on = phase(t, 2.95, 3.35) * (1 - phase(t, 3.85, 4.25));
    if (frame.current) {
      frame.current.visible = on > 0.01;
      (frame.current.material as THREE.LineBasicMaterial).opacity = 0.55 * on;
    }
    if (glow.current) glow.current.intensity = 2.2 * on;
    if (heat.current) {
      heat.current.visible = on > 0.01;
      (heat.current.material as THREE.PointsMaterial).opacity = 0.5 * on;
      const time = ambient ? clock.elapsedTime : 0;
      const attr = heatGeo.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < COUNT; i++) {
        const s = (Math.sin(i * 78.233) * 43758.5453) % 1;
        const life = ((ambient ? time * 0.25 : 0) + Math.abs(s)) % 1;
        attr.setXYZ(i, ((i % 10) / 9 - 0.5) * SIZE.L, 0.16 + life * 0.5, (Math.floor(i / 10) / 8 - 0.5) * SIZE.W + Math.sin(life * 6 + i) * 0.02);
      }
      attr.needsUpdate = true;
    }
  });

  return (
    <group>
      <lineSegments ref={frame} geometry={frameGeo} position={[0, 0.275, 0]}>
        <lineBasicMaterial color={0xd5471c} transparent opacity={0} />
      </lineSegments>
      <pointLight ref={glow} position={[0, 0.55, 0]} color={0xff9450} intensity={0} distance={2.4} decay={1.6} />
      <points ref={heat} geometry={heatGeo}>
        <pointsMaterial color={0xffa060} size={0.01} transparent opacity={0} depthWrite={false} />
      </points>
    </group>
  );
}

/** Chapter 5: a measuring plane sweeps the pallet and the dimension lines come up. */
function Inspection({ progress }: { progress: RefObject<StoryProgress> }) {
  const plane = useRef<THREE.Mesh>(null);
  const dims = useRef<THREE.Group>(null);
  useFrame(() => {
    const t = progress.current.t;
    const on = phase(t, 3.95, 4.25) * (1 - phase(t, 4.85, 5.15));
    if (plane.current) {
      plane.current.visible = on > 0.01;
      plane.current.position.x = THREE.MathUtils.lerp(-SIZE.L / 2 - 0.05, SIZE.L / 2 + 0.05, clamp01((t - 4.05) / 0.7));
      (plane.current.material as THREE.MeshBasicMaterial).opacity = 0.28 * on;
    }
    if (dims.current) dims.current.visible = phase(t, 4.2, 4.4) * (1 - phase(t, 4.9, 5.1)) > 0.5;
  });
  return (
    <>
      <mesh ref={plane} position={[0, SIZE.H / 2 + 0.02, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[SIZE.W + 0.2, SIZE.H + 0.12]} />
        <meshBasicMaterial color={0xd5471c} transparent opacity={0} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <group ref={dims}>
        <DimensionLines size={SIZE} />
      </group>
    </>
  );
}

/** Chapter 6: finished pallets drop onto the stack, ready to ship. */
function Stack({ progress }: { progress: RefObject<StoryProgress> }) {
  const groups = useRef<(THREE.Group | null)[]>([]);
  const still = useRef(createMotion());
  useFrame(() => {
    const t = progress.current.t;
    groups.current.forEach((g, i) => {
      if (!g) return;
      const k = phase(t, 5.0 + i * 0.22, 5.3 + i * 0.22);
      g.visible = k > 0.001;
      g.position.y = (i + 1) * (SIZE.H + 0.002) + (1 - k) * 0.9;
    });
  });
  return (
    <>
      {Array.from({ length: STACK }, (_, i) => (
        <group
          key={i}
          ref={(el) => {
            groups.current[i] = el;
          }}
          visible={false}
        >
          <ProceduralPallet design={DESIGN} motion={still} stamp={false} />
        </group>
      ))}
    </>
  );
}

/** Shows its children only from story position `from` on (the cut parts appear with the saw). */
function From({ progress, from, children }: { progress: RefObject<StoryProgress>; from: number; children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  useFrame(() => {
    if (group.current) group.current.visible = progress.current.t >= from;
  });
  return (
    <group ref={group} visible={false}>
      {children}
    </group>
  );
}

/** Keeps frames coming while something on screen moves by itself (saw, dust, heat). */
function Ambient({ progress, enabled }: { progress: RefObject<StoryProgress>; enabled: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  useFrame(() => {
    if (!enabled) return;
    const t = progress.current.t;
    if ((t > 0.85 && t < 2.2) || (t > 2.95 && t < 4.25)) invalidate();
  });
  return null;
}

export default function ProductionStage({ progress, invalidateRef, ambient, label, onReady, onContextLost }: Props) {
  const motion = useRef(createMotion({ lay: 1, nails: 0 }));
  const setPose = useCallback((p: Partial<StageMotion>) => Object.assign(motion.current, p), []);
  return (
    <Stage3D label={label} onReady={onReady} onContextLost={onContextLost} camera={{ fov: 32, position: [1.55, 1.05, 2.45] }}>
      <Director progress={progress} invalidateRef={invalidateRef} setPose={setPose} />
      <Ambient progress={progress} enabled={ambient} />
      <StudioLights motion={motion} />
      <TimberStack progress={progress} />
      <Saw progress={progress} ambient={ambient} />
      <From progress={progress} from={1.05}>
        <ProceduralPallet design={DESIGN} motion={motion} />
      </From>
      <Kiln progress={progress} ambient={ambient} />
      <Inspection progress={progress} />
      <Stack progress={progress} />
    </Stage3D>
  );
}
