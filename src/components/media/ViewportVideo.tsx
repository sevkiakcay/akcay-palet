"use client";

import { useEffect, useRef } from "react";
import type { VideoAsset } from "@/lib/three/media-manifest";
import { cn } from "@/lib/utils";

type Props = {
  asset: VideoAsset;
  /** With reduced motion only the poster frame is shown. */
  still?: boolean;
  className?: string;
  /** Fires when frames are actually playing (not on the poster), e.g. to fade the layer in. */
  onPlaying?: () => void;
  /** Leave the poster attribute off, e.g. when the layer stays invisible until playback starts. */
  noPoster?: boolean;
};

/**
 * Decorative, muted, looping footage that downloads nothing until it is near
 * the viewport and plays only while it is on screen. WebM first, MP4 as the
 * fallback; the poster stands in before playback and when playback is not
 * allowed (reduced motion, Save-Data, autoplay blocked).
 */
export function ViewportVideo({
  asset,
  still = false,
  className,
  onPlaying,
  noPoster = false,
}: Props) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video || still) return;
    const saveData = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection?.saveData;
    if (saveData || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          if (video.preload === "none") video.preload = "auto";
          // Autoplay can still be refused (low-power mode); the poster stays up then.
          video.play().catch(() => {});
        } else {
          video.pause();
        }
      },
      { threshold: 0.25 },
    );
    observer.observe(video);
    return () => {
      observer.disconnect();
      video.pause();
    };
  }, [still, asset]);

  return (
    <video
      ref={ref}
      muted
      loop
      playsInline
      preload="none"
      poster={noPoster ? undefined : asset.poster}
      onPlaying={onPlaying}
      aria-hidden
      tabIndex={-1}
      className={cn("h-full w-full object-cover", className)}
    >
      {asset.webm && <source src={asset.webm} type="video/webm" />}
      <source src={asset.mp4} type="video/mp4" />
    </video>
  );
}
