/**
 * Media the 3D and motion sections can use when it exists. Every entry is
 * optional: with `null` the section falls back to what's built in (the
 * procedural pallet, CSS stage lighting, the still poster), so a missing file
 * never breaks the page or the build.
 *
 * To drop in a real scan or CAD export of a pallet:
 *  1. Export it as glTF binary (`.glb`, Draco optional), metres, +Y up, centred on x/z, resting on y = 0.
 *  2. Name each mesh after its part kind so the assembly and exploded views can move it:
 *     `top_*`, `cross_*`, `block_*`, `stringer_*`, `bottom_*` (anything else stays put).
 *  3. Put it in `public/models/` and set `palletModel` below to its path.
 */
export const MEDIA = {
  palletModel: null as string | null,
  hero: {
    poster: "/cinematic/hero/hero-poster.webp",
    video720: "/cinematic/hero/hero-720.mp4",
    video1080: "/cinematic/hero/hero-1080.mp4",
  },
  /** Optional footage per production chapter (see ProductionNarrative); `null` uses the 3D stage. */
  process: {
    timber: null as string | null,
    cutting: null as string | null,
    assembly: null as string | null,
    treatment: null as string | null,
    inspection: null as string | null,
    logistics: null as string | null,
  },
} as const;
