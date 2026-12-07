"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type Props = {
  /** The brand line drawn into the scene, between the trees. */
  word: string;
  /** Right-to-left page: the copy is on the right, so the word moves to the left. */
  rtl?: boolean;
  /** Called after the first frame is on screen, to fade the layer in. */
  onReady?: () => void;
};

// Warm dusk haze: near trees read as dark silhouettes, far ones fade into it, which gives the depth.
const HAZE = 0x2a241e;

/** Small seeded generator, so the forest is the same on every visit and on the server-free first frame. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** One low-poly pine: a trunk and three stacked cones, merged, with vertex colours. */
function pineGeometry() {
  const paint = (g: THREE.BufferGeometry, hex: number) => {
    const c = new THREE.Color(hex);
    const n = g.getAttribute("position").count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return g;
  };
  const parts = [paint(new THREE.CylinderGeometry(0.07, 0.11, 1.4, 6).translate(0, 0.7, 0), 0x4a3424)];
  const tiers: [number, number, number][] = [
    [0.95, 1.5, 1.55],
    [0.75, 1.3, 2.3],
    [0.5, 1.1, 3.0],
  ];
  for (const [r, h, y] of tiers) parts.push(paint(new THREE.ConeGeometry(r, h, 7).translate(0, y, 0), 0x2b3a2c));
  const merged = mergeGeometries(parts.map((p) => p.toNonIndexed()));
  merged.computeVertexNormals();
  return merged;
}

/** Trees across a deep strip, leaving a clearing in the middle distance where the word stands. */
function Pines({ count, wordX }: { count: number; wordX: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => pineGeometry(), []);

  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const rand = rng(7);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const tint = new THREE.Color();
    let placed = 0;
    while (placed < count) {
      const x = (rand() - 0.5) * 40;
      const z = -2 - rand() * 34;
      // Clearing around the word, so it reads between trunks instead of behind a wall of needles.
      if (Math.abs(x - wordX) < 3 && z < -8 && z > -14) continue;
      // Only a few trees between the camera and the word: enough to pass in front of it, not to hide it.
      if (Math.abs(x - wordX) < 2.6 && z >= -8 && rand() > 0.25) continue;
      // Keep the camera path free.
      if (Math.abs(x) < 1.4 && z > -5) continue;
      const s = 0.8 + rand() * 0.9;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI * 2);
      m.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(s, s * (0.9 + rand() * 0.5), s));
      mesh.setMatrixAt(placed, m);
      mesh.setColorAt(placed, tint.setHSL(0.3 + rand() * 0.06, 0.12 + rand() * 0.12, 0.85 + rand() * 0.4));
      placed++;
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [count, wordX]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <instancedMesh ref={ref} args={[geometry, undefined, count]} frustumCulled={false}>
      <meshLambertMaterial vertexColors flatShading />
    </instancedMesh>
  );
}

/** Sawdust and pollen catching the low sun. */
function Motes({ count }: { count: number }) {
  const ref = useRef<THREE.Points>(null);
  const positions = useMemo(() => {
    const rand = rng(11);
    const p = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) p.set([(rand() - 0.5) * 20, rand() * 5, -rand() * 22 + 4], i * 3);
    return p;
  }, [count]);

  useFrame((_, dt) => {
    const pts = ref.current;
    if (!pts) return;
    const a = pts.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < count; i++) {
      let y = a.getY(i) + dt * (0.05 + (i % 7) * 0.012);
      if (y > 5) y = 0;
      a.setY(i, y);
      a.setX(i, a.getX(i) + Math.sin(y * 1.7 + i) * dt * 0.04);
    }
    a.needsUpdate = true;
  });

  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color={0xd9a46c} size={0.045} sizeAttenuation transparent opacity={0.7} depthWrite={false} />
    </points>
  );
}

/** The brand word drawn with the page's own display font into a texture, standing among the trees. */
function Word({ text, x }: { text: string; x: number }) {
  const meshRef = useRef<THREE.Mesh>(null);
  const [texture, setTexture] = useState<THREE.CanvasTexture | null>(null);
  const [aspect, setAspect] = useState(4);

  useEffect(() => {
    let cancelled = false;
    let made: THREE.CanvasTexture | null = null;
    const family = getComputedStyle(document.querySelector("[data-hero-title]") ?? document.body).fontFamily;
    document.fonts.ready.then(() => {
      if (cancelled) return;
      const c = document.createElement("canvas");
      const ctx = c.getContext("2d");
      if (!ctx) return;
      const size = 220;
      const font = `700 ${size}px ${family}`;
      ctx.font = font;
      ctx.letterSpacing = "18px";
      const w = Math.ceil(ctx.measureText(text).width) + 80;
      c.width = w;
      c.height = Math.ceil(size * 1.3);
      ctx.font = font;
      ctx.letterSpacing = "18px";
      ctx.fillStyle = "#efe9dd";
      ctx.textBaseline = "middle";
      ctx.fillText(text, 40, c.height / 2);
      made = new THREE.CanvasTexture(c);
      made.colorSpace = THREE.SRGBColorSpace;
      made.anisotropy = 4;
      setAspect(c.width / c.height);
      setTexture(made);
    });
    return () => {
      cancelled = true;
      made?.dispose();
    };
  }, [text]);

  // Rises slowly out of the fog as the camera arrives.
  useFrame(({ clock }) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const t = Math.min(1, Math.max(0, (clock.elapsedTime - 0.8) / 3.2));
    const e = 1 - Math.pow(1 - t, 3);
    (mesh.material as THREE.MeshBasicMaterial).opacity = 0.92 * e;
    mesh.position.y = 4.1 + 0.45 * e;
  });

  if (!texture) return null;
  const height = 1.55;
  return (
    <mesh ref={meshRef} position={[x, 4.1, -11]}>
      <planeGeometry args={[height * aspect, height]} />
      <meshBasicMaterial map={texture} transparent opacity={0} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/** Slow dolly into the forest, then a gentle drift that follows the pointer a little. */
function CameraRig() {
  const pointer = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const move = (e: PointerEvent) => {
      pointer.current.x = e.clientX / window.innerWidth - 0.5;
      pointer.current.y = e.clientY / window.innerHeight - 0.5;
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);

  useFrame(({ clock, camera }) => {
    const t = clock.elapsedTime;
    const arrive = 1 - Math.pow(1 - Math.min(1, t / 7), 3);
    const z = 9 - 4 * arrive;
    const x = Math.sin(t * 0.09) * 0.45 + pointer.current.x * 0.5;
    const y = 1.55 + Math.sin(t * 0.13) * 0.08 - pointer.current.y * 0.25;
    camera.position.x += (x - camera.position.x) * 0.04;
    camera.position.y += (y - camera.position.y) * 0.04;
    camera.position.z = z;
    camera.lookAt(camera.position.x * 0.4, 2.1, -12);
  });

  return null;
}

/**
 * Decorative 3D pine forest behind the hero copy: the raw material of every
 * pallet. The brand word stands in a clearing, so trees pass in front of it
 * and behind it as the camera drifts. Purely decorative (aria-hidden); the
 * caller only mounts it where 3D runs well and motion is welcome.
 */
export default function ForestBackdrop({ word, rtl = false, onReady }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const [portrait] = useState(() => window.innerWidth < window.innerHeight);
  const readyRef = useRef(onReady);

  useEffect(() => {
    readyRef.current = onReady;
  });

  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    io.observe(node);
    return () => io.disconnect();
  }, []);

  // Wide screens: the copy owns one side, so the word stands on the other, above the 3D pallet. Portrait
  // screens have no free spot (pallet band on top, copy below), so they get the forest without the word.
  const wordX = rtl ? -3.4 : 3.4;

  return (
    <div ref={wrapRef} aria-hidden className="absolute inset-0">
      <Canvas
        frameloop={visible ? "always" : "never"}
        dpr={[1, 1.5]}
        camera={{ fov: portrait ? 62 : 42, near: 0.1, far: 60, position: [0, 1.55, 9] }}
        gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
        onCreated={({ scene }) => {
          scene.background = new THREE.Color(HAZE);
          scene.fog = new THREE.FogExp2(HAZE, 0.05);
          requestAnimationFrame(() => requestAnimationFrame(() => readyRef.current?.()));
        }}
      >
        <hemisphereLight args={[0xf0c49a, 0x1a1510, 1.4]} />
        {/* Low sun from the back right for warm rims, and a soft front fill so trunks keep some colour. */}
        <directionalLight position={[8, 6, -16]} intensity={2.2} color={0xffb27a} />
        <directionalLight position={[-3, 4, 8]} intensity={0.55} color={0xcfd6e0} />
        <mesh rotation-x={-Math.PI / 2} position={[0, 0, -12]}>
          <planeGeometry args={[80, 60]} />
          <meshLambertMaterial color={0x2a241d} />
        </mesh>
        <Pines count={portrait ? 90 : 150} wordX={wordX} />
        <Motes count={portrait ? 140 : 260} />
        {!portrait && <Word text={word} x={wordX} />}
        <CameraRig />
      </Canvas>
    </div>
  );
}
