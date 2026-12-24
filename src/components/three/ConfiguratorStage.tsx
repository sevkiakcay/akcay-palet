"use client";

import { useEffect, useMemo, useRef, type ComponentRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { gsap } from "gsap";
import * as THREE from "three";
import type { PalletDesign, PartKind } from "@/lib/pallet/model";
import { palletParts } from "@/lib/three/pallet-parts";
import { BOARD_LEADER, DimensionLines, DIM_OFFSET } from "./DimensionLines";
import { createMotion, type StageMotion } from "./motion";
import { ProceduralPallet } from "./ProceduralPallet";
import Stage3D from "./Stage3D";
import { StudioLights } from "./StudioLights";

export type ConfiguratorControl = { reset: () => void; zoom: (dir: 1 | -1) => void };

type Labels = { L: string; W: string; H: string; board: string };

type Props = {
  design: PalletDesign;
  /** How far the layers are apart, 0 (assembled) to 1. */
  explode: number;
  /** The change comes from dragging the slider: follow it closely instead of easing over. */
  scrubbing: boolean;
  autoRotate: boolean;
  /** The visitor took hold of the pallet. */
  onGrab: () => void;
  technical: boolean;
  showDims: boolean;
  /** Wheel/pinch zoom only once the visitor has engaged the stage, so scrolling past it never gets captured. */
  zoomEnabled: boolean;
  reducedMotion: boolean;
  labels: Labels;
  /** Part kind picked in the component legend beside the stage. */
  highlight: PartKind | null;
  label: string;
  /** Plain prop (not `ref`) so it survives `next/dynamic`. */
  controlRef: RefObject<ConfiguratorControl | null>;
  onContextLost: () => void;
  onReady: () => void;
};

/** Three-quarter view from the front right, a little above. */
const VIEW_DIR = new THREE.Vector3(0.52, 0.47, 0.73).normalize();
/** A long lens: boards stay almost parallel, as in a product photo. */
const FOV = 16;
const LIFT = 0.17;

function fitDistance(size: { L: number; W: number }) {
  // Width of the pallet as this view shows it, with room for the dimension chips.
  const seen = size.L * 0.81 + size.W * 0.58;
  return (seen * 1.15) / (2 * Math.tan((FOV / 2) * (Math.PI / 180)) * (4 / 3)) + 0.5;
}

/** Orbit with damping; re-frames when the footprint changes; reset and step zoom for the on-screen buttons. */
function Camera({
  size,
  zoomEnabled,
  controlRef,
  motion,
  autoRotate,
  onGrab,
}: {
  size: { L: number; W: number; H: number };
  zoomEnabled: boolean;
  controlRef: Props["controlRef"];
  motion: RefObject<StageMotion>;
  autoRotate: boolean;
  onGrab: () => void;
}) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const invalidate = useThree((s) => s.invalidate);
  const dist = fitDistance(size);
  const raised = useRef(0);

  // The exploded stack is taller: keep its middle in the frame and step back a little.
  useFrame(({ camera }) => {
    const c = controls.current;
    const lift = motion.current.lift;
    if (!c || lift === raised.current) return;
    const dy = (lift - raised.current) * 1.5;
    raised.current = lift;
    c.target.y += dy;
    camera.position.y += dy;
    camera.zoom = 1 - 0.14 * (lift / LIFT);
    camera.updateProjectionMatrix();
  });

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const target = new THREE.Vector3(0, size.H / 2 + raised.current * 1.5, 0);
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
      autoRotate={autoRotate}
      autoRotateSpeed={2.2}
      onStart={onGrab}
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
    new THREE.Vector3(-L / 2 - o + 0.02, H + 0.055, W / 2),
    new THREE.Vector3(L * 0.3, H + BOARD_LEADER, -W / 2 + 0.05),
  ];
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

function Explode({ motion, explode, scrubbing, reducedMotion }: { motion: RefObject<StageMotion>; explode: number; scrubbing: boolean; reducedMotion: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const tween = gsap.to(motion.current, {
      lift: explode * LIFT,
      duration: reducedMotion ? 0 : scrubbing ? 0.18 : 0.9,
      ease: scrubbing ? "power2.out" : "power3.inOut",
      onUpdate: invalidate,
      onComplete: invalidate,
    });
    return () => {
      tween.kill();
    };
  }, [explode, scrubbing, reducedMotion, motion, invalidate]);
  return null;
}

export default function ConfiguratorStage({ design, explode, scrubbing, autoRotate, onGrab, technical, showDims, zoomEnabled, reducedMotion, labels, highlight, label, controlRef, onContextLost, onReady }: Props) {
  const motion = useRef(createMotion());
  const chips = useRef<(HTMLSpanElement | null)[]>([]);
  const size = useMemo(() => palletParts(design).size, [design]);
  const anchors = useMemo(() => dimAnchors(size, DIM_OFFSET), [size]);
  const footprint = useMemo<[number, number]>(() => [size.L, size.W], [size]);
  const dimsVisible = showDims && explode < 0.01;
  const chipText = [labels.L, labels.W, labels.H, labels.board];
  return (
    <>
      <Stage3D label={label} onContextLost={onContextLost} onReady={onReady} look="daylight" camera={{ fov: FOV, position: [VIEW_DIR.x * 5, VIEW_DIR.y * 5, VIEW_DIR.z * 5] }}>
        <Camera size={size} zoomEnabled={zoomEnabled} controlRef={controlRef} motion={motion} autoRotate={autoRotate} onGrab={onGrab} />
        <Explode motion={motion} explode={explode} scrubbing={scrubbing} reducedMotion={reducedMotion} />
        {!technical && <StudioLights motion={motion} look="daylight" shadowMap={2048} footprint={footprint} />}
        <ProceduralPallet design={design} motion={motion} highlight={highlight} technical={technical} quality="high" />
        <DimensionLines size={size} visible={dimsVisible} board />
        <LabelPins anchors={anchors} chips={chips} />
      </Stage3D>
      <div aria-hidden className={dimsVisible ? "pointer-events-none absolute inset-0 overflow-hidden" : "hidden"}>
        {chipText.map((text, i) => (
          <span
            key={i}
            ref={(el) => {
              chips.current[i] = el;
            }}
            className="absolute top-0 left-0 rounded-full bg-[#171514]/95 px-2 py-1 font-mono text-[10.5px] leading-none whitespace-nowrap text-[#fff3e4] ring-1 ring-[#a8502e] sm:px-2.5 sm:py-1.5 sm:text-[12px] [direction:ltr]"
          >
            {text}
          </span>
        ))}
      </div>
    </>
  );
}
