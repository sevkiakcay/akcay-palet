"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import { cn } from "@/lib/utils";

type Props = {
  children: ReactNode;
  /** Accessible name of the stage; whatever it shows is also on the page as text. */
  label: string;
  /** Called once if the GL context is lost (GPU reset, too many contexts): swap in the still fallback. */
  onContextLost?: () => void;
  /** Called once the GL context exists and the first frame has been requested. */
  onReady?: () => void;
  camera?: { position?: [number, number, number]; fov?: number };
  shadows?: boolean;
  /** "daylight": bright studio on a light backdrop; keeps photographed wood at its own colour. */
  look?: "graphite" | "daylight";
  className?: string;
  /** Extra condition for rendering, e.g. a section being pinned; combined with on-screen visibility. */
  active?: boolean;
};

/**
 * Shared R3F canvas: transparent (the section paints the backdrop), renders
 * only when asked (`frameloop="demand"`; drivers call `invalidate()`), stops
 * entirely while scrolled out of view, caps the pixel ratio at 2 (at least 1.5 in
 * daylight, where dark edges on a pale floor show every stair-step), and reports
 * context loss so the caller can fall back to a still image.
 */
export default function Stage3D({ children, label, onContextLost, onReady, camera, shadows = true, look = "graphite", className, active = true }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const lostRef = useRef(onContextLost);
  const readyRef = useRef(onReady);

  useEffect(() => {
    lostRef.current = onContextLost;
    readyRef.current = onReady;
  });

  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: "120px 0px" });
    io.observe(node);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={wrapRef} role="img" aria-label={label} className={cn("absolute inset-0", className)}>
      <Canvas
        frameloop={visible && active ? "demand" : "never"}
        dpr={look === "daylight" ? [1.5, 2] : [1, 2]}
        shadows={shadows ? "percentage" : false}
        camera={{ fov: camera?.fov ?? 32, near: 0.05, far: 40, position: camera?.position ?? [2.4, 1.5, 2.8] }}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          // Neutral keeps the photographed pine at its own colour (ACES bleaches it); same as the workshop studio.
          gl.toneMapping = THREE.NeutralToneMapping;
          gl.toneMappingExposure = look === "daylight" ? 1 : 0.84;
          gl.domElement.addEventListener(
            "webglcontextlost",
            (e) => {
              e.preventDefault();
              lostRef.current?.();
            },
            { once: true },
          );
          requestAnimationFrame(() => readyRef.current?.());
        }}
        aria-hidden
        tabIndex={-1}
      >
        {children}
      </Canvas>
    </div>
  );
}
