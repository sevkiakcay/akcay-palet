"use client";

import { useEffect, useMemo, useRef, type ComponentRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Line, OrbitControls } from "@react-three/drei";
import { gsap } from "gsap";
import * as THREE from "three";
import type { PalletDesign } from "@/lib/pallet/model";
import { palletParts } from "@/lib/three/pallet-parts";
import { createMotion, type StageMotion } from "./motion";
import { ProceduralPallet } from "./ProceduralPallet";
import Stage3D from "./Stage3D";
import { StudioLights } from "./StudioLights";

export type ConfiguratorControl = { reset: () => void; zoom: (dir: 1 | -1) => void };

type Labels = { L: string; W: string; H: string; board: string };

type Props = {
  design: PalletDesign;
  exploded: boolean;
  showDims: boolean;
  /** Wheel/pinch zoom only once the visitor has engaged the stage, so scrolling past it never gets captured. */
  zoomEnabled: boolean;
  reducedMotion: boolean;
  labels: Labels;
  label: string;
  /** Plain prop (not `ref`) so it survives `next/dynamic`. */
  controlRef: RefObject<ConfiguratorControl | null>;
  onContextLost: () => void;
  onReady: () => void;
};

const DIM_COLOR = "#d5471c";
const DIM_OFFSET = 0.08;
const VIEW_DIR = new THREE.Vector3(1.15, 0.85, 1.35).normalize();

function fitDistance(size: { L: number; W: number }) {
  return Math.max(size.L, size.W) * 2.15 + 0.6;
}

/** Orbit with damping; re-frames when the footprint changes; reset and step zoom for the on-screen buttons. */
function Camera({
  size,
  zoomEnabled,
  controlRef,
}: {
  size: { L: number; W: number; H: number };
  zoomEnabled: boolean;
  controlRef: Props["controlRef"];
}) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const invalidate = useThree((s) => s.invalidate);
  const dist = fitDistance(size);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const target = new THREE.Vector3(0, size.H / 2, 0);
    const dir = c.object.position.clone().sub(c.target).normalize();
    c.target.copy(target);
    c.object.position.copy(target).addScaledVector(dir.lengthSq() > 0 ? dir : VIEW_DIR, dist);
    c.update();
    invalidate();
  }, [size.H, dist, invalidate]);

  useEffect(() => {
    controlRef.current = {
      reset: () => {
        const c = controls.current;
        if (!c) return;
        c.object.position.copy(c.target).addScaledVector(VIEW_DIR, dist);
        c.update();
        invalidate();
      },
      zoom: (dir) => {
        const c = controls.current;
        if (!c) return;
        const offset = c.object.position.clone().sub(c.target);
        const len = THREE.MathUtils.clamp(offset.length() * (dir > 0 ? 0.84 : 1.19), c.minDistance, c.maxDistance);
        c.object.position.copy(c.target).addScaledVector(offset.normalize(), len);
        c.update();
        invalidate();
      },
    };
    return () => {
      controlRef.current = null;
    };
  }, [controlRef, dist, invalidate]);

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      enablePan={false}
      enableZoom={zoomEnabled}
      minDistance={dist * 0.45}
      maxDistance={dist * 1.8}
      minPolarAngle={0.12}
      maxPolarAngle={1.48}
    />
  );
}

type Anchors = [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];

function dimAnchors({ L, W, H }: { L: number; W: number; H: number }, o: number): Anchors {
  return [
    new THREE.Vector3(0, 0.001, W / 2 + o + 0.06),
    new THREE.Vector3(L / 2 + o + 0.1, 0.001, 0),
    new THREE.Vector3(-L / 2 - o - 0.1, H / 2, W / 2),
    new THREE.Vector3(L / 2 - 0.05, H + 0.05, W / 2),
  ];
}

/** Dimension lines with end ticks on the floor (length, width) and at the front-left corner (height). */
function DimensionLines({ size, visible }: { size: { L: number; W: number; H: number }; visible: boolean }) {
  const { L, W, H } = size;
  const segs = useMemo(() => {
    const o = DIM_OFFSET;
    const tick = 0.025;
    const p = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const zf = W / 2 + o;
    const xr = L / 2 + o;
    const xl = -L / 2 - o;
    return [
      p(-L / 2, 0.001, zf), p(L / 2, 0.001, zf),
      p(-L / 2, 0.001, zf - tick), p(-L / 2, 0.001, zf + tick),
      p(L / 2, 0.001, zf - tick), p(L / 2, 0.001, zf + tick),
      p(xr, 0.001, -W / 2), p(xr, 0.001, W / 2),
      p(xr - tick, 0.001, -W / 2), p(xr + tick, 0.001, -W / 2),
      p(xr - tick, 0.001, W / 2), p(xr + tick, 0.001, W / 2),
      p(xl, 0, W / 2), p(xl, H, W / 2),
      p(xl - tick, 0, W / 2), p(xl + tick, 0, W / 2),
      p(xl - tick, H, W / 2), p(xl + tick, H, W / 2),
    ];
  }, [L, W, H]);
  return <Line points={segs} segments color={DIM_COLOR} lineWidth={1.4} visible={visible} />;
}

/**
 * Pins the HTML dimension chips (rendered outside the canvas) to their 3D anchors on every drawn
 * frame. Plain DOM writes rather than drei's <Html>, which throws on unmount under React 19.
 */
function LabelPins({ anchors, chips }: { anchors: Anchors; chips: RefObject<(HTMLSpanElement | null)[]> }) {
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, size }) => {
    anchors.forEach((a, i) => {
      const el = chips.current[i];
      if (!el) return;
      v.copy(a).project(camera);
      const x = (v.x * 0.5 + 0.5) * size.width;
      const y = (-v.y * 0.5 + 0.5) * size.height;
      el.style.transform = `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      el.style.display = v.z > 1 ? "none" : "";
    });
  });
  return null;
}

function Explode({ motion, exploded, reducedMotion }: { motion: RefObject<StageMotion>; exploded: boolean; reducedMotion: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const target = { lift: exploded ? 0.1 : 0, spread: exploded ? 0.07 : 0 };
    const tween = gsap.to(motion.current, {
      ...target,
      duration: reducedMotion ? 0 : 0.9,
      ease: "power3.inOut",
      onUpdate: invalidate,
      onComplete: invalidate,
    });
    return () => {
      tween.kill();
    };
  }, [exploded, reducedMotion, motion, invalidate]);
  return null;
}

export default function ConfiguratorStage({ design, exploded, showDims, zoomEnabled, reducedMotion, labels, label, controlRef, onContextLost, onReady }: Props) {
  const motion = useRef(createMotion());
  const chips = useRef<(HTMLSpanElement | null)[]>([]);
  const size = useMemo(() => palletParts(design).size, [design]);
  const anchors = useMemo(() => dimAnchors(size, DIM_OFFSET), [size]);
  const dimsVisible = showDims && !exploded;
  const chipText = [labels.L, labels.W, labels.H, labels.board];
  return (
    <>
      <Stage3D label={label} onContextLost={onContextLost} onReady={onReady} camera={{ fov: 30, position: [2.2, 1.6, 2.6] }}>
        <Camera size={size} zoomEnabled={zoomEnabled} controlRef={controlRef} />
        <Explode motion={motion} exploded={exploded} reducedMotion={reducedMotion} />
        <StudioLights motion={motion} />
        <ProceduralPallet design={design} motion={motion} />
        <DimensionLines size={size} visible={dimsVisible} />
        <LabelPins anchors={anchors} chips={chips} />
      </Stage3D>
      <div aria-hidden className={dimsVisible ? "pointer-events-none absolute inset-0 overflow-hidden" : "hidden"}>
        {chipText.map((text, i) => (
          <span
            key={i}
            ref={(el) => {
              chips.current[i] = el;
            }}
            className="absolute top-0 left-0 rounded-sm bg-graphite/85 px-1.5 py-0.5 font-mono text-[10.5px] leading-none whitespace-nowrap text-ivory ring-1 ring-industrial/60 [direction:ltr]"
          >
            {text}
          </span>
        ))}
      </div>
    </>
  );
}
