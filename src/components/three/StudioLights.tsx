"use client";

import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { ContactShadows } from "@react-three/drei";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { smooth, type StageMotion } from "./motion";

const RIGS = {
  graphite: { key: 2.9, rim: 1.5, fill: 0.65, hemi: 0.3, env: 0.32, keyColor: 0xffefd8, shadow: 0.6, blur: 2.6 },
  // A big soft window: more light from all around, a gentler key and a brown shadow on the pale floor.
  daylight: { key: 1.72, rim: 0.4, fill: 0.3, hemi: 0.5, env: 0.5, keyColor: 0xfffaf3, shadow: 0.75, blur: 1.6 },
};

/** Wide, soft brown shade that a large studio light leaves around an object on a pale floor. */
function softPool() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const x = c.getContext("2d");
  if (x) {
    const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgba(52,34,22,${(0.5 * Math.pow(Math.cos((i / 8) * Math.PI * 0.5), 1.7)).toFixed(3)})`);
    x.fillStyle = g;
    x.fillRect(0, 0, 256, 256);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Restrained product-studio rig on a graphite stage, matching the workshop's:
 * warm daylight key from front-right (casting the only shadow map), a cool rim
 * from behind that separates the pine from the dark, a warm ivory fill, a soft room
 * reflection, and contact shadows on the floor.
 * `motion.light` fades the rig up rim-first, as if the studio lights come on.
 */
export function StudioLights({ motion, shadowMap = 1024, look = "graphite", footprint }: { motion: RefObject<StageMotion>; shadowMap?: number; look?: keyof typeof RIGS; /** Daylight: length and width of what stands on the floor, metres, for its wide soft shadow. */ footprint?: [number, number] }) {
  const key = useRef<THREE.DirectionalLight>(null);
  const rim = useRef<THREE.DirectionalLight>(null);
  const fill = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);

  const rig = RIGS[look];
  const pool = useMemo(() => (footprint ? softPool() : null), [footprint]);
  useEffect(() => () => pool?.dispose(), [pool]);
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
    scene.environmentIntensity = rig.env * smooth(l);
    if (rim.current) rim.current.intensity = rig.rim * smooth(l * 2);
    if (key.current) key.current.intensity = rig.key * smooth(l * 1.4 - 0.3);
    if (fill.current) fill.current.intensity = rig.fill * smooth(l);
    if (hemi.current) hemi.current.intensity = rig.hemi * smooth(l);
  });

  return (
    <>
      <hemisphereLight ref={hemi} args={[0xf1efe9, look === "daylight" ? 0xcfc4b4 : 0x2a2826, rig.hemi]} />
      <directionalLight
        ref={key}
        position={[2.2, 3.4, 2.6]}
        color={rig.keyColor}
        intensity={rig.key}
        castShadow
        shadow-mapSize={[shadowMap, shadowMap]}
        shadow-radius={look === "daylight" ? 7 : 4}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-1.4}
        shadow-camera-right={1.4}
        shadow-camera-top={1.4}
        shadow-camera-bottom={-1.4}
        shadow-camera-near={0.5}
        shadow-camera-far={9}
      />
      <directionalLight ref={rim} position={[-2.8, 1.6, -3]} color={0xd6e4ff} intensity={rig.rim} />
      <directionalLight ref={fill} position={[-2.6, 0.7, 2.2]} color={0xf1efe9} intensity={rig.fill} />
      <ContactShadows position={[0, 0.0005, 0]} opacity={rig.shadow} scale={4.5} blur={rig.blur} far={1.2} resolution={512} color={look === "daylight" ? "#2b1c10" : "#000000"} />
      {look === "daylight" && (
        <mesh rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[8, 8]} />
          <shadowMaterial color={0x39261a} opacity={0.16} />
        </mesh>
      )}
      {pool && footprint && (
        <mesh rotation-x={-Math.PI / 2} position-y={-0.001} scale={[footprint[0] * 1.75, footprint[1] * 2, 1]}>
          <planeGeometry />
          <meshBasicMaterial map={pool} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      )}
    </>
  );
}
