"use client";

import { useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { ContactShadows } from "@react-three/drei";
import type * as THREE from "three";
import { smooth, type StageMotion } from "./motion";

/**
 * Restrained product-studio rig on a graphite stage: warm key from front-right
 * (casting the only shadow map), a warm rim from behind that separates the
 * timber from the dark, a cool low fill, and soft contact shadows on the floor.
 * `motion.light` fades the rig up rim-first, as if the studio lights come on.
 */
export function StudioLights({ motion, shadowMap = 1024 }: { motion: RefObject<StageMotion>; shadowMap?: number }) {
  const key = useRef<THREE.DirectionalLight>(null);
  const rim = useRef<THREE.DirectionalLight>(null);
  const fill = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);

  useFrame(() => {
    const l = motion.current.light;
    if (rim.current) rim.current.intensity = 3.4 * smooth(l * 2);
    if (key.current) key.current.intensity = 2.5 * smooth(l * 1.4 - 0.3);
    if (fill.current) fill.current.intensity = 0.55 * smooth(l);
    if (hemi.current) hemi.current.intensity = 0.55 * smooth(l);
  });

  return (
    <>
      <hemisphereLight ref={hemi} args={[0xfbf7f0, 0x241a12, 0.55]} />
      <directionalLight
        ref={key}
        position={[2.2, 3.4, 2.6]}
        color={0xfff8ef}
        intensity={2.5}
        castShadow
        shadow-mapSize={[shadowMap, shadowMap]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-1.4}
        shadow-camera-right={1.4}
        shadow-camera-top={1.4}
        shadow-camera-bottom={-1.4}
        shadow-camera-near={0.5}
        shadow-camera-far={9}
      />
      <directionalLight ref={rim} position={[-2.8, 1.6, -3]} color={0xffd2aa} intensity={3.4} />
      <directionalLight ref={fill} position={[-2.6, 0.7, 2.2]} color={0xdfe7f5} intensity={0.55} />
      <ContactShadows position={[0, 0.0005, 0]} opacity={0.6} scale={4.5} blur={2.6} far={1.2} resolution={512} color="#000000" />
    </>
  );
}
