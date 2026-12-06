"use client";

import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { gsap } from "gsap";
import * as THREE from "three";
import { BASE } from "@/lib/pallet/model";
import { createMotion, smooth, type StageMotion } from "./motion";
import { PalletModel } from "./PalletModel";
import Stage3D from "./Stage3D";
import { StudioLights } from "./StudioLights";

export type HeroIntroState = "playing" | "done";
export type HeroIntroControl = { skip: () => void; replay: () => void };

type CameraMotion = { orbit: number; shake: number };

type Props = {
  label: string;
  rtl: boolean;
  /** Plain prop (not `ref`) so it survives `next/dynamic`. */
  controlRef: RefObject<HeroIntroControl | null>;
  onReady: () => void;
  onState: (s: HeroIntroState) => void;
  onContextLost: () => void;
};

const TARGET = new THREE.Vector3(0, 0.07, 0);

/**
 * Frames the pallet beside the headline: on wide screens it is pushed to the
 * side opposite the text (right in LTR, left in RTL), on tall screens up above
 * it. The camera orbits in from a low three-quarter angle as `orbit` goes 0→1
 * and shudders briefly with `shake` when the nails go in.
 */
function CameraRig({ cam, rtl }: { cam: RefObject<CameraMotion>; rtl: boolean }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const aspect = size.width / Math.max(1, size.height);

  // Fraction of the frame the pallet is pushed by, sideways on wide screens and upwards on tall ones.
  const wide = aspect >= 1.15;
  const shift = wide ? 0.2 : 0.24;

  useEffect(() => {
    const { width: w, height: h } = size;
    if (wide) camera.setViewOffset(w * (1 + 2 * shift), h, rtl ? 2 * shift * w : 0, 0, w, h);
    else camera.setViewOffset(w, h * (1 + 2 * shift), 0, 2 * shift * h, w, h);
    camera.updateProjectionMatrix();
    invalidate();
    return () => camera.clearViewOffset();
  }, [camera, size, wide, shift, rtl, invalidate]);

  // The view offset shows a window of a larger frustum (i.e. zooms in by 1 + 2·shift), so back off by the same
  // factor; then far enough that the 1.2 m pallet fits the narrower of the two fields of view.
  const fitDistance = useMemo(() => {
    const vHalf = THREE.MathUtils.degToRad(camera.fov / 2);
    const hHalf = Math.atan(Math.tan(vHalf) * aspect);
    const radius = wide ? 0.62 : 0.98;
    return Math.max(wide ? 3.05 : 3.1, radius / Math.tan(Math.min(vHalf, hHalf))) * (1 + 2 * shift);
  }, [camera.fov, aspect, wide, shift]);

  useFrame(({ clock, camera: cam3 }) => {
    const { orbit, shake } = cam.current;
    const k = smooth(orbit);
    const az = THREE.MathUtils.lerp(-1.25, rtl ? -0.55 : 0.62, k);
    const el = THREE.MathUtils.lerp(0.18, 0.42, k);
    const dist = fitDistance * THREE.MathUtils.lerp(1.22, 1, k);
    const sx = shake > 0 ? Math.sin(clock.elapsedTime * 70) * 0.006 * shake : 0;
    const sy = shake > 0 ? Math.sin(clock.elapsedTime * 91 + 1) * 0.005 * shake : 0;
    cam3.position.set(
      sx + TARGET.x + dist * Math.cos(el) * Math.sin(az),
      sy + TARGET.y + dist * Math.sin(el),
      TARGET.z + dist * Math.cos(el) * Math.cos(az),
    );
    cam3.lookAt(TARGET);
  });
  return null;
}

/**
 * The 8-second assembly: 0–1 s parts emerge from the dark under the rim light,
 * 1–3 s they align mid-air, 3–5 s they come together layer by layer, 5–6 s
 * the nails drive in (with a little camera shake), 6–8 s the camera orbits
 * round to the finished pallet.
 */
function Timeline({
  motion,
  cam,
  controlRef,
  onReady,
  onState,
}: {
  motion: RefObject<StageMotion>;
  cam: RefObject<CameraMotion>;
  controlRef: Props["controlRef"];
  onReady: () => void;
  onState: (s: HeroIntroState) => void;
}) {
  const invalidate = useThree((s) => s.invalidate);
  const callbacks = useRef({ onReady, onState });
  useEffect(() => {
    callbacks.current = { onReady, onState };
  });

  useEffect(() => {
    const m = motion.current;
    const c = cam.current;
    const tl = gsap.timeline({
      paused: true,
      onUpdate: invalidate,
      onStart: () => callbacks.current.onState("playing"),
      onComplete: () => callbacks.current.onState("done"),
    });
    tl.set(m, { scatter: 1, lift: 0.3, spread: 0, nails: 0, light: 0 }, 0)
      .set(c, { orbit: 0, shake: 0 }, 0)
      .to(m, { light: 0.55, duration: 1.2, ease: "power1.inOut" }, 0)
      .to(m, { scatter: 0.82, duration: 1, ease: "sine.out" }, 0)
      .to(m, { scatter: 0, duration: 2, ease: "power2.inOut" }, 1)
      .to(m, { light: 0.8, duration: 2, ease: "sine.inOut" }, 1.2)
      .to(m, { lift: 0, duration: 2, ease: "power3.in" }, 3)
      .to(m, { nails: 1, duration: 0.95, ease: "power2.in" }, 5);
    for (const at of [5.32, 5.62, 5.9]) {
      tl.to(c, { shake: 1, duration: 0.04, ease: "none" }, at).to(c, { shake: 0, duration: 0.22, ease: "power2.out" }, at + 0.04);
    }
    tl.to(c, { orbit: 1, duration: 2.6, ease: "power2.inOut" }, 5.6).to(m, { light: 1, duration: 1.6, ease: "sine.out" }, 6);

    controlRef.current = {
      skip: () => tl.progress(1),
      replay: () => tl.restart(),
    };

    // Draw the dark first frame, let the caller fade out the still, then roll.
    invalidate();
    const raf = requestAnimationFrame(() => {
      callbacks.current.onReady();
      tl.play(0);
    });
    return () => {
      cancelAnimationFrame(raf);
      tl.kill();
      controlRef.current = null;
    };
  }, [motion, cam, controlRef, invalidate]);

  return null;
}

export default function HeroAssembly({ label, rtl, controlRef, onReady, onState, onContextLost }: Props) {
  const motion = useRef(createMotion({ scatter: 1, lift: 0.3, nails: 0, light: 0 }));
  const cam = useRef<CameraMotion>({ orbit: 0, shake: 0 });
  return (
    <Stage3D label={label} onContextLost={onContextLost} camera={{ fov: 30, position: [0, 1, 4] }}>
      <Timeline motion={motion} cam={cam} controlRef={controlRef} onReady={onReady} onState={onState} />
      <CameraRig cam={cam} rtl={rtl} />
      <StudioLights motion={motion} />
      <PalletModel design={BASE} motion={motion} preferModel />
    </Stage3D>
  );
}
