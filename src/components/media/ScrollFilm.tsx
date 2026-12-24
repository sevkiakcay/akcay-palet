"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { preload } from "react-dom";
import { capability } from "@/lib/three/capability";
import type { FilmScrubber } from "@/lib/three/film-scrubber";
import type { ScrollFilmAsset } from "@/lib/three/media-manifest";
import { cn } from "@/lib/utils";

/**
 * From lg up the shot opens closer in, which moves the craftsman (left of centre in the picture) beside the copy.
 * RTL has the copy on the other side and needs almost no zoom. Must match the poster's lg classes below.
 */
const OPENING_WIDE = { scale: 1.5, origin: [0, 0.1] as [number, number] };
const OPENING_WIDE_RTL = { scale: 1.08, origin: [0, 0.1] as [number, number] };
const OPENING_BAND = { scale: 1, origin: [0.5, 0.5] as [number, number] };
const WIDE = "(min-width: 1024px)";

export type ScrollFilmControl = { setProgress: (progress: number) => void };

type Props = {
  film: ScrollFilmAsset;
  controlRef: RefObject<ScrollFilmControl | null>;
  /** The film can't run here (reduced motion, Save-Data, no GPU): only the first frame is shown. */
  onUnavailable: () => void;
  rtl?: boolean;
};

/**
 * Film scrubbed by the scroll, drawn with three.js. The first frame is a
 * normal responsive image (the LCP element); three.js and the frames load once
 * the page is idle and the canvas takes over on the same picture.
 */
export function ScrollFilm({ film, controlRef, onUnavailable, rtl = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState(false);
  const { base, widths, width, height } = film.poster;
  const srcSet = (ext: "avif" | "webp") => widths.map((w) => `${base}-${w}.${ext} ${w}w`).join(", ");
  const largest = `${base}-${widths.at(-1)}`;
  preload(`${largest}.avif`, { as: "image", type: "image/avif", imageSrcSet: srcSet("avif"), imageSizes: "100vw", fetchPriority: "high" });

  useEffect(() => {
    const canvas = canvasRef.current;
    const box = canvas?.parentElement;
    if (!canvas || !box) return;
    if (capability() !== "ok") {
      onUnavailable();
      return;
    }
    const wide = window.matchMedia(WIDE);
    let scrubber: FilmScrubber | undefined;
    let progress = 0;
    let cancelled = false;
    let run = 0;
    controlRef.current = {
      setProgress: (p) => {
        progress = p;
        scrubber?.setProgress(p);
      },
    };
    const resize = () => scrubber?.resize(box.clientWidth, box.clientHeight);
    const observer = new ResizeObserver(resize);

    const start = async () => {
      const id = ++run;
      const { FilmScrubber } = await import("@/lib/three/film-scrubber");
      if (cancelled || id !== run) return;
      const set = film.sets.find((s) => window.matchMedia(`(min-width: ${s.minWidth}px)`).matches) ?? film.sets[0];
      try {
        scrubber = new FilmScrubber(canvas, {
          dir: set.dir,
          count: set.count,
          opening: !wide.matches ? OPENING_BAND : rtl ? OPENING_WIDE_RTL : OPENING_WIDE,
          // Phones follow the finger closely; wheels and trackpads get a longer glide.
          response: window.matchMedia("(pointer: coarse)").matches ? 16 : 9,
          dust: wide.matches ? 70 : 24,
          onReady: () => setLive(true),
          onLost: () => {
            setLive(false);
            onUnavailable();
          },
        });
      } catch {
        onUnavailable();
        return;
      }
      resize();
      scrubber.setProgress(progress);
      observer.observe(box);
    };
    const restart = () => {
      // Crossing the breakpoint (rotating a tablet) changes the frame set and the framing.
      scrubber?.dispose();
      scrubber = undefined;
      void start();
    };

    const canIdle = "requestIdleCallback" in window;
    const idle = canIdle ? window.requestIdleCallback(() => void start(), { timeout: 2000 }) : 0;
    const timer = canIdle ? undefined : setTimeout(() => void start(), 600);
    wide.addEventListener("change", restart);
    return () => {
      cancelled = true;
      if (canIdle) window.cancelIdleCallback(idle);
      clearTimeout(timer);
      wide.removeEventListener("change", restart);
      observer.disconnect();
      scrubber?.dispose();
      controlRef.current = null;
    };
  }, [film, controlRef, onUnavailable, rtl]);

  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden">
      <picture>
        <source type="image/avif" srcSet={srcSet("avif")} sizes="100vw" />
        <source type="image/webp" srcSet={srcSet("webp")} sizes="100vw" />
        <img
          src={`${largest}.webp`}
          alt=""
          width={width}
          height={height}
          fetchPriority="high"
          className={cn(
            "absolute inset-0 h-full w-full object-cover select-none lg:origin-[0%_10%]",
            rtl ? "lg:scale-[1.08]" : "lg:scale-[1.5]",
          )}
        />
      </picture>
      <canvas ref={canvasRef} className={cn("absolute inset-0 h-full w-full transition-opacity duration-300", live ? "opacity-100" : "opacity-0")} />
    </div>
  );
}
