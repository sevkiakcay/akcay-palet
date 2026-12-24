"use client";

import { useEffect, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { ContactShadows } from "@react-three/drei";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { smooth, type StageMotion } from "./motion";

const KEY = 2.9;
const RIM = 1.5;
const FILL = 0.65;
const HEMI = 0.3;
const ENV = 0.32;

/**
 * Restrained product-studio rig on a graphite stage, matching the workshop's:
 * warm daylight key from front-right (casting the only shadow map), a cool rim
 * from behind that separates the pine from the dark, a warm ivory fill, a soft room
 * reflection, and contact shadows on the floor.
 * `motion.light` fades the rig up rim-first, as if the studio lights come on.
 */
export function StudioLights({ motion, shadowMap = 1024 }: { motion: RefObject<StageMotion>; shadowMap?: number }) {
  const key = useRef<THREE.DirectionalLight>(null);
  const rim = useRef<THREE.DirectionalLight>(null);
  const fill = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);

  const get = useThree((s) => s.get);

  useEffect(() => {
    const { gl, scene, invalidate } = get();
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const env = pmrem.fromScene(room, 0.04);
    room.dispose();
    pmrem.dispose();
    scene.environment = env.texture;
    invalidate();
    return () => {
      scene.environment = null;
      env.dispose();
    };
  }, [get]);

  useFrame(({ scene }) => {
    const l = motion.current.light;
    scene.environmentIntensity = ENV * smooth(l);
    if (rim.current) rim.current.intensity = RIM * smooth(l * 2);
    if (key.current) key.current.intensity = KEY * smooth(l * 1.4 - 0.3);
    if (fill.current) fill.current.intensity = FILL * smooth(l);
    if (hemi.current) hemi.current.intensity = HEMI * smooth(l);
  });

  return (
    <>
      <hemisphereLight ref={hemi} args={[0xf1efe9, 0x2a2826, HEMI]} />
      <directionalLight
        ref={key}
        position={[2.2, 3.4, 2.6]}
        color={0xffefd8}
        intensity={KEY}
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
      <directionalLight ref={rim} position={[-2.8, 1.6, -3]} color={0xd6e4ff} intensity={RIM} />
      <directionalLight ref={fill} position={[-2.6, 0.7, 2.2]} color={0xf1efe9} intensity={FILL} />
      <ContactShadows position={[0, 0.0005, 0]} opacity={0.6} scale={4.5} blur={2.6} far={1.2} resolution={512} color="#000000" />
    </>
  );
}
