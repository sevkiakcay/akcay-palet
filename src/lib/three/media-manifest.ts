/**
 * Every piece of media the cinematic sections can use, in one place. All
 * entries are optional: with `null` a section falls back to what is built in
 * (the procedural 3D pallet, the studio still, CSS lighting), so a missing
 * file never breaks the page or the build. Nothing here is generated at
 * runtime, and nothing is listed that does not exist in `public/`.
 *
 * Full specifications (codecs, sizes, bitrates, naming, review rules) and the
 * list of assets still to be produced: docs/media/README.md.
 */

/** Where footage comes from. Shown to visitors, so it must be true. */
export type MediaSource =
  /** Filmed at Akçay Palet's own facility. */
  | "facility"
  /** Illustrative: 3D, AI-generated (Flow, Higgsfield…) or stock. Labelled as such on the page. */
  | "concept";

export type VideoAsset = {
  /** VP9/AV1 WebM, tried first. */
  webm?: string;
  /** H.264 MP4, the fallback every browser plays. */
  mp4: string;
  /** First frame as AVIF/WebP, same aspect, shown until the video can play and instead of it with reduced motion. */
  poster: string;
  source: MediaSource;
};

export type ModelAsset = {
  /** glTF binary in `public/models/`. Metres, +Y up, centred on x/z, resting on y = 0. */
  url: string;
  /** Geometry compressed with Draco (KHR_draco_mesh_compression); decoder is self-hosted in /draco/. */
  draco?: boolean;
  /** Textures in KTX2/Basis (KHR_texture_basisu); transcoder is self-hosted in /basis/. */
  ktx2?: boolean;
  source: MediaSource;
};

export const PROCESS_CHAPTERS = [
  "sourcing",
  "processing",
  "cutting",
  "assembly",
  "treatment",
  "inspection",
  "warehouse",
  "logistics",
] as const;
export type ProcessChapter = (typeof PROCESS_CHAPTERS)[number];

export const MEDIA = {
  /**
   * A real scan or CAD export of the pallet, used instead of the procedural
   * model in the hero. Mesh names must start with the part kind (`top_`,
   * `cross_`, `block_`, `stringer_`, `bottom_`) so the assembly and exploded
   * views can move them; anything else stays put.
   */
  palletModel: null as ModelAsset | null,

  /** Transparent render of the procedural pallet: `${base}-${width}.{avif,webp}`. */
  still: {
    base: "/cinematic/hero/hero-studio",
    widths: [640, 1000, 1400],
    width: 1400,
    height: 710,
  },

  /**
   * Pre-rendered hero film for devices that should not run WebGL (it would
   * replace the still there). The earlier hero-720/1080.mp4 and
   * hero-poster.webp in public/cinematic/hero/ are retired: their frames show
   * EPAL/IPPC-style marks that Akçay Palet has not documented the right to use.
   */
  heroFilm: null as VideoAsset | null,

  /**
   * Muted ambient loop behind the hero copy, used where the 3D forest backdrop can't run (no fast WebGL):
   * a craftsman nailing a pallet deck. AI-generated source, so `concept` (labelled "illustrative" on the page).
   * Cut to the clean frames 60-93 (the earlier frames show a nailer that never touches the wood, smeared hands
   * and a morphing pallet), slowed to half speed, played forward and back for a seamless loop, blurred and
   * darkened so the EPAL/IPPC-style stamps on the blocks are not legible. No audio track.
   */
  heroBackdrop: {
    webm: "/cinematic/hero/intro-720.webm",
    mp4: "/cinematic/hero/intro-720.mp4",
    poster: "/cinematic/hero/intro-poster.webp",
    source: "concept",
  } as VideoAsset | null,

  /** Footage per production chapter; `null` keeps the 3D stage for that chapter. */
  process: {
    sourcing: null,
    processing: null,
    cutting: null,
    assembly: null,
    treatment: null,
    inspection: null,
    warehouse: null,
    logistics: null,
  } as Record<ProcessChapter, VideoAsset | null>,
};
