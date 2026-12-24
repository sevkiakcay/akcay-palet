"use client";

import { useEffect, useImperativeHandle, useRef, type RefObject } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { gsap } from "gsap";
import type { PalletDesign } from "@/lib/pallet/model";
import { PineLibrary } from "@/lib/three/pine-textures";
import { htStampTexture, redrawMarks, STAMP_FONT } from "@/lib/three/pallet-decals";
import { galvanizedMaterial, nailDimpleGeometry, nailDimpleMaterial, nailHeadGeometry } from "@/lib/three/pallet-hardware";
import { buildWorkshopPallet, type BuiltPallet } from "./workshop-pallet";
import { createStudio, type Studio } from "./workshop-studio";
import { Sawdust } from "./sawdust";
import { buildCallouts, type CalloutFocus, type Callouts } from "./callouts";

export type CameraKind = "iso" | "top" | "front" | "side" | "under" | "stamp";

export type PalletSceneHandle = {
  /** JPEG data URL of the pallet seen from the default angle — attached to the quote request. */
  snapshot: () => string | null;
};

type Props = {
  design: PalletDesign;
  camera: CameraKind;
  /** Bumped whenever the camera should snap back to `camera`, even if the kind didn't change. */
  cameraNonce: number;
  active: boolean;
  label: string;
  onUnavailable: () => void;
  /** Plain prop (not `ref`) so it survives `next/dynamic`. */
  handleRef?: RefObject<PalletSceneHandle | null>;
  /** Index of the top-deck board to highlight (from the editor), or -1 for none. */
  highlightTop?: number;
  /** Spec field hovered or being edited: its dimension / parts get orange callout lines. */
  focus?: CalloutFocus;
};

type CameraPose = { pos: THREE.Vector3; target: THREE.Vector3 };

type SceneState = {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  studio: Studio;
  pine: PineLibrary;
  htTexture: THREE.Texture;
  nailGeometry: THREE.BufferGeometry;
  nailMaterial: THREE.Material;
  dimpleGeometry: THREE.BufferGeometry;
  dimpleMaterial: THREE.MeshStandardMaterial;
  anisotropy: number;
  dust: Sawdust;
  pallet: BuiltPallet | null;
  callouts: Callouts | null;
  assembly: gsap.core.Timeline | null;
  camTween: gsap.core.Tween | null;
  /** Where the running camera move ends, or null once it has arrived or been interrupted by a drag. */
  camGoal: CameraPose | null;
  calloutTween: gsap.core.Tween | null;
  /** Keep rendering every frame until this time (ms): tweens are running. */
  busyUntil: number;
  dirty: boolean;
  reducedMotion: boolean;
  /** Design the current pallet was built from. */
  built: PalletDesign | null;
};

const EASE = "power3.out";

function busy(s: SceneState, seconds: number) {
  s.busyUntil = Math.max(s.busyUntil, performance.now() + seconds * 1000 + 120);
}

/** Same part list (count, kinds, orientation): the change can be eased in place instead of re-assembled. */
function sameStructure(a: BuiltPallet, b: BuiltPallet) {
  if (a.parts.length !== b.parts.length) return false;
  return a.parts.every((p, i) => p.part.kind === b.parts[i].part.kind && p.part.rotY === b.parts[i].part.rotY);
}

function sameGeometry(a: BuiltPallet, b: BuiltPallet) {
  return a.parts.every((p, i) => {
    const q = b.parts[i].part;
    return p.part.pos.every((v, k) => Math.abs(v - q.pos[k]) < 1e-6) && p.part.size.every((v, k) => Math.abs(v - q.size[k]) < 1e-6);
  });
}

/** Controlled assembly line: bottom layer first, each part drops in, lands with a micro-bounce and a puff of sawdust, then the nails go in. */
function assemble(s: SceneState, p: BuiltPallet) {
  const tl = gsap.timeline({ defaults: { ease: EASE } });
  const perLayer = new Map<number, number>();
  p.parts.forEach(({ part, mesh, rest }) => {
    const order = perLayer.get(part.layer) ?? 0;
    perLayer.set(part.layer, order + 1);
    const at = part.layer * 0.26 + order * 0.045;
    const drop = 0.11 + part.layer * 0.025;
    const wobble = (part.seed - 0.5) * 0.08;
    mesh.visible = false;
    mesh.position.y = rest.y + drop;
    mesh.rotation.z = wobble;
    tl.set(mesh, { visible: true }, at)
      .to(mesh.position, { y: rest.y - 0.0022, duration: 0.42 }, at)
      .to(mesh.rotation, { z: 0, duration: 0.42 }, at)
      .to(mesh.position, { y: rest.y + 0.0028, duration: 0.08, ease: "sine.out" }, at + 0.42)
      .to(mesh.position, { y: rest.y, duration: 0.12, ease: "sine.inOut" }, at + 0.5);
    if (!s.reducedMotion) {
      const [wx, , wz] = part.rotY ? [part.size[2], 0, part.size[0]] : part.size;
      tl.call(() => s.dust.emit(rest.x, rest.y - part.size[1] / 2, rest.z, wx, wz, part.layer === 0 ? 22 : 14), [], at + 0.4);
    }
  });
  const n = p.layout.nails.length;
  if (n) {
    for (let i = 0; i < n; i++) p.setNail(i, 0);
    const drive = { k: 0 };
    const start = (p.parts.at(-1)?.part.layer ?? 0) * 0.26 + 0.55;
    tl.to(
      drive,
      {
        k: 1,
        duration: 0.6 + n * 0.008,
        ease: "none",
        onUpdate: () => {
          for (let i = 0; i < n; i++) {
            const local = Math.min(1, Math.max(0, drive.k * 1.8 - (i / n) * 0.8));
            p.setNail(i, local <= 0 ? 0 : gsap.parseEase("power2.in")(local));
          }
        },
      },
      start,
    );
  }
  busy(s, tl.duration());
  return tl;
}

/** Same parts, new sizes: each part glides from where it is now, also mid-animation, to its new box. */
function settle(s: SceneState, prev: BuiltPallet, next: BuiltPallet) {
  const tl = gsap.timeline({ defaults: { ease: EASE, duration: 0.45 } });
  next.parts.forEach(({ part, mesh, rest }, i) => {
    const { part: old, mesh: from } = prev.parts[i];
    mesh.position.copy(from.position);
    mesh.scale.set(
      (old.size[0] * from.scale.x) / part.size[0],
      (old.size[1] * from.scale.y) / part.size[1],
      (old.size[2] * from.scale.z) / part.size[2],
    );
    tl.to(mesh.position, { x: rest.x, y: rest.y, z: rest.z }, 0).to(mesh.scale, { x: 1, y: 1, z: 1 }, 0);
  });
  if (next.nails) {
    next.nails.visible = false;
    tl.set(next.nails, { visible: true });
  }
  busy(s, tl.duration());
  return tl;
}

function rebuild(s: SceneState, d: PalletDesign, animate: boolean) {
  s.assembly?.kill();
  s.assembly = null;
  const prev = s.pallet;
  const next = buildWorkshopPallet(d, s);
  s.scene.add(next.group);
  s.studio.setFootprint(next.layout.size.L, next.layout.size.W);
  s.pallet = next;
  if (animate && !s.reducedMotion) {
    if (!prev || !sameStructure(prev, next)) s.assembly = assemble(s, next);
    else if (!sameGeometry(prev, next)) s.assembly = settle(s, prev, next);
  }
  prev?.dispose();
  s.built = d;
  s.dirty = true;
}

function cameraPose(s: SceneState, d: PalletDesign, kind: CameraKind): CameraPose {
  const size = s.pallet ? s.pallet.layout.size : { L: d.L / 1000, W: d.W / 1000, H: 0.15 };
  const span = Math.max(size.L, size.W);
  const H = size.H;
  const target = new THREE.Vector3(0, H / 2, 0);
  let pos: THREE.Vector3;
  const anchor = s.pallet?.htAnchor;
  if (kind === "stamp" && anchor) {
    // Close-up on the ISPM-15 mark, slightly from the right and above so the bevel catches the key light.
    target.copy(anchor);
    pos = anchor.clone().add(new THREE.Vector3(0.1, 0.05, 0.4));
  } else if (kind === "top") pos = new THREE.Vector3(0, span * 2.1, 0.0001);
  else if (kind === "front") pos = new THREE.Vector3(0, H / 2 + 0.05, span * 2.3);
  else if (kind === "side") pos = new THREE.Vector3(span * 2.3, H / 2 + 0.05, 0);
  else if (kind === "under") pos = new THREE.Vector3(span * 1.2, -span * 1.1, span * 1.3);
  else pos = new THREE.Vector3(span * 1.08, span * 0.84, span * 1.26);
  // Narrow (portrait) stages need the camera further back so the pallet isn't cropped left and right.
  const fit = s.camera.aspect < 1.25 ? 1.25 / s.camera.aspect : 1;
  pos.sub(target).multiplyScalar(fit).add(target);
  return { pos, target };
}

const spanOf = (p: BuiltPallet) => Math.max(p.layout.size.L, p.layout.size.W);

/** Keeps the pallet the same size on screen after a size change, from whatever angle the visitor is looking. */
function followSize(s: SceneState, before: number) {
  if (!s.pallet) return;
  const k = spanOf(s.pallet) / before;
  if (Math.abs(k - 1) < 1e-4) return;
  const { pos, target } = s.camGoal ?? { pos: s.camera.position, target: s.controls.target };
  const to = target.clone().setY(s.pallet.layout.size.H / 2);
  const dir = pos.clone().sub(target);
  const dist = THREE.MathUtils.clamp(dir.length() * k, s.controls.minDistance, s.controls.maxDistance);
  glideCamera(s, { pos: dir.setLength(dist).add(to), target: to }, true);
}

function moveCamera(s: SceneState, d: PalletDesign, kind: CameraKind, smooth: boolean) {
  glideCamera(s, cameraPose(s, d, kind), smooth);
}

function glideCamera(s: SceneState, goal: CameraPose, smooth: boolean) {
  const { pos, target } = goal;
  s.camTween?.kill();
  s.camGoal = null;
  if (!smooth || s.reducedMotion) {
    s.camera.position.copy(pos);
    s.controls.target.copy(target);
    s.controls.update();
    s.dirty = true;
    return;
  }
  const from = { p: s.camera.position.clone(), t: s.controls.target.clone() };
  const k = { v: 0 };
  s.camTween = gsap.to(k, {
    v: 1,
    duration: 1.1,
    ease: "power3.inOut",
    onUpdate: () => {
      s.camera.position.lerpVectors(from.p, pos, k.v);
      s.controls.target.lerpVectors(from.t, target, k.v);
      s.controls.update();
    },
    onComplete: () => {
      s.camGoal = null;
    },
  });
  s.camGoal = goal;
  busy(s, 1.1);
}

/** WebGL view of the pallet. Lives only on the client; reports back if WebGL is missing so the UI can fall back to the drawing. */
export function PalletScene({ design, camera, cameraNonce, active, label, onUnavailable, handleRef, highlightTop = -1, focus = null }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<SceneState | null>(null);
  const activeRef = useRef(active);
  const designRef = useRef(design);
  const cameraRef = useRef(camera);
  const onUnavailableRef = useRef(onUnavailable);

  useEffect(() => {
    activeRef.current = active;
    designRef.current = design;
    cameraRef.current = camera;
    onUnavailableRef.current = onUnavailable;
    const s = stateRef.current;
    if (s && active) s.dirty = true;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    } catch {
      onUnavailableRef.current();
      return;
    }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    const scene = new THREE.Scene();
    const studio = createStudio(renderer, scene);
    const cam = new THREE.PerspectiveCamera(35, 1, 0.01, 50);
    const controls = new OrbitControls(cam, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.rotateSpeed = 0.8;
    controls.minDistance = 0.22;
    controls.maxDistance = 8;

    const anisotropy = renderer.capabilities.getMaxAnisotropy();
    const dust = new Sawdust();
    scene.add(dust.points);
    const s: SceneState = {
      renderer,
      scene,
      camera: cam,
      controls,
      studio,
      pine: new PineLibrary("high", anisotropy),
      htTexture: htStampTexture(anisotropy),
      nailGeometry: nailHeadGeometry(),
      nailMaterial: galvanizedMaterial(),
      dimpleGeometry: nailDimpleGeometry(),
      dimpleMaterial: nailDimpleMaterial(),
      anisotropy,
      dust,
      pallet: null,
      callouts: null,
      assembly: null,
      camTween: null,
      camGoal: null,
      calloutTween: null,
      busyUntil: 0,
      dirty: true,
      built: null,
      reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    };
    stateRef.current = s;
    s.pine.onPaint(() => {
      s.dirty = true;
    });
    // A drag takes over from any camera move in flight.
    const onStart = () => {
      s.camTween?.kill();
      s.camGoal = null;
    };
    controls.addEventListener("start", onStart);
    // Wheel and pinch zoom are applied inside the event, so the next update() in the loop reports no movement.
    const onChange = () => {
      s.dirty = true;
    };
    controls.addEventListener("change", onChange);

    const resize = () => {
      const r = wrap.getBoundingClientRect();
      const w = Math.max(10, r.width);
      const h = Math.max(10, r.height);
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
      s.dirty = true;
    };
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    resize();
    rebuild(s, designRef.current, true);
    moveCamera(s, designRef.current, "iso", false);

    // The marks are drawn in Space Grotesk: repaint them in place once the web font is in.
    let disposed = false;
    if (document.fonts && !document.fonts.check(STAMP_FONT)) {
      document.fonts
        .load(STAMP_FONT)
        .then(() => {
          if (disposed) return;
          s.htTexture.userData.redraw?.();
          if (s.pallet) redrawMarks(s.pallet.group);
          s.dirty = true;
        })
        .catch(() => {});
    }

    const timer = new THREE.Timer();
    let raf = 0;
    const loop = (ts: number) => {
      raf = requestAnimationFrame(loop);
      timer.update(ts);
      const dt = Math.min(0.05, timer.getDelta());
      const moved = controls.update(dt);
      const dusty = dust.update(dt);
      s.callouts?.sync();
      if (!activeRef.current) return;
      if (moved || dusty || s.dirty || performance.now() < s.busyUntil) {
        renderer.render(scene, cam);
        s.dirty = false;
      }
    };
    raf = requestAnimationFrame(loop);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.removeEventListener("start", onStart);
      controls.removeEventListener("change", onChange);
      controls.dispose();
      s.assembly?.kill();
      s.camTween?.kill();
      s.calloutTween?.kill();
      s.callouts?.dispose();
      s.pallet?.dispose();
      dust.dispose();
      studio.dispose();
      s.pine.dispose();
      s.htTexture.dispose();
      s.nailGeometry.dispose();
      s.nailMaterial.dispose();
      s.dimpleGeometry.dispose();
      s.dimpleMaterial.map?.dispose();
      s.dimpleMaterial.dispose();
      renderer.dispose();
      stateRef.current = null;
    };
  }, []);

  useEffect(() => {
    const s = stateRef.current;
    if (!s || s.built === design) return;
    const before = s.pallet ? spanOf(s.pallet) : 0;
    rebuild(s, design, true);
    // Keep the close-up on the mark when the pallet changes size; leave it if the mark goes away.
    if (cameraRef.current === "stamp") moveCamera(s, design, s.pallet?.htAnchor ? "stamp" : "iso", true);
    else if (before) followSize(s, before);
  }, [design]);

  useEffect(() => {
    const s = stateRef.current;
    if (s) moveCamera(s, designRef.current, camera, true);
  }, [camera, cameraNonce]);

  // Orange callouts for the hovered spec field and the top board focused in the editor.
  useEffect(() => {
    const s = stateRef.current;
    if (!s?.pallet) return;
    s.calloutTween?.kill();
    s.callouts?.dispose();
    s.callouts = buildCallouts(s.pallet, focus, highlightTop);
    s.dirty = true;
    const c = s.callouts;
    if (!c) return;
    s.scene.add(c.group);
    if (s.reducedMotion) return;
    const k = { v: 0 };
    c.setOpacity(0);
    s.calloutTween = gsap.to(k, { v: 1, duration: 0.25, ease: "power2.out", onUpdate: () => c.setOpacity(k.v) });
    busy(s, 0.25);
  }, [highlightTop, focus, design]);

  useImperativeHandle(handleRef, () => ({
    snapshot() {
      const s = stateRef.current;
      if (!s) return null;
      try {
        s.camTween?.kill();
        s.assembly?.progress(1);
        const prev = s.camera.position.clone();
        const prevT = s.controls.target.clone();
        const calloutsVisible = s.callouts?.group.visible;
        if (s.callouts) s.callouts.group.visible = false;
        moveCamera(s, designRef.current, "iso", false);
        s.renderer.render(s.scene, s.camera);
        const src = s.renderer.domElement;
        const w = 640;
        const h = Math.round((w * src.height) / src.width);
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        c.getContext("2d")?.drawImage(src, 0, 0, w, h);
        const url = c.toDataURL("image/jpeg", 0.78);
        if (s.callouts) s.callouts.group.visible = calloutsVisible ?? true;
        s.camera.position.copy(prev);
        s.controls.target.copy(prevT);
        s.controls.update();
        s.dirty = true;
        return url.length < 180000 ? url : c.toDataURL("image/jpeg", 0.55);
      } catch {
        return null;
      }
    },
  }));

  return (
    <div ref={wrapRef} className="absolute inset-0">
      <canvas ref={canvasRef} aria-label={label} className="block h-full w-full touch-none" />
    </div>
  );
}
