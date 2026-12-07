import type { ImgHTMLAttributes } from "react";
import { preload } from "react-dom";
import { MEDIA } from "@/lib/three/media-manifest";

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "srcSet" | "width" | "height"> & {
  /** CSS `sizes`: how wide the still is drawn at each breakpoint. */
  sizes: string;
};

const { widths, base, width, height } = MEDIA.still;
const srcSet = (ext: "avif" | "webp") => widths.map((w) => `${base}-${w}.${ext} ${w}w`).join(", ");

/**
 * Transparent render of the finished procedural pallet, shown before (or
 * instead of) a live 3D stage. AVIF where supported, WebP otherwise, each in
 * three widths, so a phone fetches ~11 KB instead of the full 1400 px file.
 */
export function StudioStill({ sizes, alt = "", className, ...img }: Props) {
  // Above the fold (the hero) the still is the LCP element: announce it in <head> so the
  // fetch starts with the HTML instead of after the stylesheet.
  if (img.fetchPriority === "high") {
    preload(`${base}-${widths.at(-1)}.avif`, { as: "image", type: "image/avif", imageSrcSet: srcSet("avif"), imageSizes: sizes, fetchPriority: "high" });
  }
  return (
    <picture>
      <source type="image/avif" srcSet={srcSet("avif")} sizes={sizes} />
      <source type="image/webp" srcSet={srcSet("webp")} sizes={sizes} />
      <img src={`${base}-${widths.at(-1)}.webp`} alt={alt} width={width} height={height} className={className} {...img} />
    </picture>
  );
}
