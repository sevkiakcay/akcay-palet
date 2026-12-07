"use client";

import { useEffect, useRef, useState } from "react";
import { preload } from "react-dom";
import type { HeroFilmAsset } from "@/lib/three/media-manifest";
import { cn } from "@/lib/utils";

type Props = {
  film: HeroFilmAsset;
  /** CSS `sizes` of the poster. */
  sizes: string;
  /** Paused by the visitor (the hero's pause button). */
  paused: boolean;
  /** Reports whether the film is actually running, so the pause button only shows when there is motion to stop. */
  onPlayingChange?: (playing: boolean) => void;
  className?: string;
};

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

/**
 * Muted background loop for the hero. The poster is the LCP image (preloaded, AVIF/WebP);
 * the video is only fetched once the page is idle, fades in when it actually plays, and
 * pauses off screen. Reduced motion, Save-Data or a refused autoplay keep the poster.
 */
export function HeroFilm({
  film,
  sizes,
  paused,
  onPlayingChange,
  className,
}: Props) {
  const ref = useRef<HTMLVideoElement>(null);
  const pausedRef = useRef(paused);
  const [visible, setVisible] = useState(false);
  const { base, widths, width, height } = film.poster;
  const srcSet = (ext: "avif" | "webp") =>
    widths.map((w) => `${base}-${w}.${ext} ${w}w`).join(", ");
  preload(`${base}-${widths.at(-1)}.avif`, {
    as: "image",
    type: "image/avif",
    imageSrcSet: srcSet("avif"),
    imageSizes: sizes,
    fetchPriority: "high",
  });

  useEffect(() => {
    const video = ref.current;
    if (!video || window.matchMedia(REDUCED_MOTION).matches) return;
    const saveData = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection?.saveData;
    if (saveData) return;

    let observer: IntersectionObserver | undefined;
    const start = () => {
      const pick =
        film.sources.find(
          (s) => window.matchMedia(`(min-width: ${s.minWidth}px)`).matches,
        ) ?? film.sources.at(-1)!;
      video.src = video.canPlayType('video/webm; codecs="vp9"')
        ? pick.webm
        : pick.mp4;
      observer = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting && !pausedRef.current)
            video.play().catch(() => {});
          else video.pause();
        },
        { threshold: 0.2 },
      );
      observer.observe(video);
    };
    // After the page is idle, so the film never competes with the poster or the page's scripts.
    const ric = "requestIdleCallback" in window;
    const idle = ric ? window.requestIdleCallback(start, { timeout: 2500 }) : 0;
    const timer = ric ? undefined : setTimeout(start, 1200);
    return () => {
      if (ric) window.cancelIdleCallback(idle);
      clearTimeout(timer);
      observer?.disconnect();
      video.pause();
    };
  }, [film]);

  useEffect(() => {
    pausedRef.current = paused;
    const video = ref.current;
    if (!video || !video.src) return;
    if (paused) video.pause();
    else video.play().catch(() => {});
  }, [paused]);

  return (
    <div
      aria-hidden
      className={cn("absolute inset-0 overflow-hidden", className)}
    >
      <picture>
        <source type="image/avif" srcSet={srcSet("avif")} sizes={sizes} />
        <source type="image/webp" srcSet={srcSet("webp")} sizes={sizes} />
        <img
          src={`${base}-${widths.at(-1)}.webp`}
          alt=""
          width={width}
          height={height}
          fetchPriority="high"
          className="absolute inset-0 h-full w-full object-cover object-[68%_50%] select-none lg:object-center"
        />
      </picture>
      <video
        ref={ref}
        muted
        loop
        playsInline
        preload="none"
        tabIndex={-1}
        onPlaying={() => {
          setVisible(true);
          onPlayingChange?.(true);
        }}
        className={cn(
          "absolute inset-0 h-full w-full object-cover object-[68%_50%] transition-opacity duration-1000 ease-precise lg:object-center",
          visible ? "opacity-100" : "opacity-0",
        )}
      />
    </div>
  );
}
