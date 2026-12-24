# Media specification and asset requirements

Every cinematic section works with no media at all: the procedural 3D pallet
and the studio still stand in. Real footage and models are drop-ins,
registered in one file, `src/lib/three/media-manifest.ts`. A missing or
`null` entry never breaks the page or the build.

**Rule:** only list files that exist in `public/`. Nothing on the site may
suggest that footage or a model exists when it does not. Do not register
generated or stock material as `source: "facility"`.

## Where media appears

| Slot (manifest key) | Section | Used when | Fallback |
|---|---|---|---|
| `palletModel` | Hero intro | WebGL available | Procedural pallet |
| `still` | Hero, configurator, production stage | Always, before the 3D loads, and instead of it | — (exists) |
| `heroFilm` | Hero, scrubbed by the scroll | WebGL available, no reduced motion or Save-Data | First frame (poster) |
| `process.sourcing` … `process.logistics` | Production story, chapters 1–8 | That chapter is on screen | 3D stage for that chapter |

## Labelling: real or illustrative

Every video entry has a `source` field:

- `"facility"`: filmed at Akçay Palet's own site. The stage shows the label **"Tesisimizden görüntü"**.
- `"concept"`: Google Flow, Higgsfield, other AI tools, 3D renders or stock. The stage shows **"Temsili görsel"**.
- With no footage, the 3D stage shows **"Temsili 3D animasyon"**.

The label is visible text, not just an `aria-label`. Do not remove it.

## Video (`VideoAsset`)

| | Spec |
|---|---|
| Container / codec | WebM: VP9 (or AV1). MP4: H.264 High, `+faststart`. Provide both; WebM is tried first. |
| Resolution | 1280 × 720 (16:9) for chapter stages, 1920 × 1080 for `heroFilm`. Also provide a 720p version of the hero film. |
| Length | 4–8 s seamless loop. No audio track (videos are muted). |
| Bitrate | ≤ 1.5 Mbit/s at 720p, ≤ 3 Mbit/s at 1080p. Target ≤ 1.2 MB per chapter clip. |
| Frame rate | 24 or 25 fps. |
| Colour | Rec.709. Graded to the site palette: graphite shadows, warm timber mid-tones, no neon. |
| Poster | First frame, same aspect ratio. AVIF (quality ~55) and WebP. Under 60 KB. |
| Content | Must not show certification marks (EPAL, IPPC/ISPM-15 stamps, ISO logos) unless Akçay Palet holds and has documented the right to use them. No faces without consent. No competitor branding. |
| Naming | `public/cinematic/process/<chapter>-720.webm`, `…-720.mp4`, `…-poster.avif` |

Example ffmpeg commands:

```bash
ffmpeg -i in.mov -an -vf scale=1280:-2 -c:v libvpx-vp9 -b:v 1.2M -row-mt 1 -pass 1 -f null /dev/null
ffmpeg -i in.mov -an -vf scale=1280:-2 -c:v libvpx-vp9 -b:v 1.2M -row-mt 1 -pass 2 cutting-720.webm
ffmpeg -i in.mov -an -vf scale=1280:-2 -c:v libx264 -profile:v high -crf 24 -preset slow -movflags +faststart cutting-720.mp4
```

Playback rules (handled by `ViewportVideo`):

- `preload="none"`, so nothing downloads until the section is near the viewport.
- Plays only while on screen and pauses off screen.
- Shows only the poster with reduced motion or Save-Data.

## 3D model (`ModelAsset`)

| | Spec |
|---|---|
| Format | glTF 2.0 binary (`.glb`) |
| Units / axes | Metres, +Y up. Centred on x/z, resting on y = 0. |
| Mesh names | Start with the part kind: `top_*`, `cross_*`, `block_*`, `stringer_*`, `bottom_*`. The exploded view lifts by layer using these names. |
| Geometry | Draco (`KHR_draco_mesh_compression`), set `draco: true`. Under 40k triangles for the whole pallet. |
| Textures | KTX2/Basis (`KHR_texture_basisu`), set `ktx2: true`. 1024² maximum. Base colour, normal and ORM. |
| Size | Under 1.5 MB total |
| Decoders | Self-hosted in `public/draco/` and `public/basis/`. Run `npm run sync:decoders` after upgrading `three`. |

Blender export settings: File → Export → glTF 2.0, Format: glTF Binary, Apply Modifiers, Compression on (level 6).
Then:

```bash
npx gltf-transform etc1s in.glb out.glb   # or uastc for hero close-ups
```

Register the model as follows:

```ts
palletModel: { url: "/models/akcay-eur.glb", draco: true, ktx2: true, source: "facility" },
```

Use `"facility"` only if the model is a scan or a CAD export of Akçay Palet's real product.

## Still images

- `public/cinematic/hero/pine-studio-{640,1000,1400}.{avif,webp}`: a transparent render of the home configurator's pallet (daylight studio, dimensions off; 1400 × 800, cropped from the 4:3 stage at full width so it lines up with the live 3D), served by `<StudioStill>` through `<picture>`, `srcset` and `sizes`. The hero preloads it as the LCP image.
- To regenerate after changing the procedural model, render on a transparent background at 1400 × 800, then:

```bash
node -e 'const s=require("sharp");for(const w of [640,1000,1400]){s("pine-studio.webp").resize(w).avif({quality:55}).toFile(`pine-studio-${w}.avif`);s("pine-studio.webp").resize(w).webp({quality:80,alphaQuality:90}).toFile(`pine-studio-${w}.webp`)}'
```

## Hero scroll film (in use)

`public/cinematic/hero-daylight/`: numbered WebP frames, drawn by three.js (`src/lib/three/film-scrubber.ts`)
and tied to the scroll in `Hero.tsx`.

| Set | Used on | Frames | Total |
|---|---|---|---|
| `1920/` | ≥ 1024 px | 112 | 6.7 MB |
| `1280/` | phones, portrait tablets | 112 | 3.9 MB |
| `poster-*` | everyone, LCP image | first frame | 12–59 KB |

- Source: a 10 s AI-generated clip (Higgsfield), so `source: "concept"` (label "Temsili görsel").
- The heat-treatment stamp **TR-45-1750 HT** is Akçay Palet's own number, confirmed by the owner. Keep the permit on file.
  Because of it the film must not be mirrored.
- 112 of 241 frames, spread by how much the picture moves.
- Frames load after the page is idle, coarse to fine; about a dozen stay decoded around the playhead.
- To replace it with facility footage: export numbered frames from `000.webp`, update `count` and set `source: "facility"`.
- The previous film (dark workshop, 85 frames) is kept unused in `public/cinematic/hero-scroll/`.

## Retired files (kept, not used)

`public/cinematic/hero/hero-720.mp4`, `hero-1080.mp4`, `hero-poster.webp`
and `hero-og.jpg` come from an earlier hero film. Their frames show
EPAL/IPPC-style marks, so they are no longer used on the page.
`hero-og.jpg` is still the social share image (`src/lib/seo.ts`) until a
replacement is approved. They have not been deleted; deleting them needs the
owner's approval.

## Assets still needed

None of these exist yet. The site uses the fallback shown.

| # | Asset | Chapter / slot | Preferred source | Fallback in use |
|---|---|---|---|---|
| 1 | Log yard / incoming timber, 6 s loop | `process.sourcing` | Facility footage | 3D log pile |
| 2 | Timber sorting, moisture check, stickered stacks | `process.processing` | Facility footage | 3D stickered stack |
| 3 | Saw line cutting deck boards | `process.cutting` | Facility footage | 3D saw and dust |
| 4 | Nailing station, pallet assembly | `process.assembly` | Facility footage | 3D assembly |
| 5 | Heat-treatment kiln, door, temperature log | `process.treatment` | Facility footage. Do not show the ISPM-15 mark unless authorised. | 3D kiln |
| 6 | Dimension and moisture inspection | `process.inspection` | Facility footage | 3D scan plane and dimensions |
| 7 | Warehouse stacks, forklift | `process.warehouse` | Facility footage | 3D racking |
| 8 | Truck or container loading | `process.logistics` | Facility footage | 3D container |
| 9 | Real hero shot from the facility | `heroFilm` | Facility footage, one continuous camera move | AI-based concept film (see above) |
| 10 | Pallet GLB (scan/CAD of the EUR 1200 × 800) | `palletModel` | Blender/CAD (`facility` only if it is the real product) | Procedural model |
| 11 | Open Graph image without certification marks | `src/lib/seo.ts` | Render of the procedural pallet plus wordmark, 1200 × 630 | Current `hero-og.jpg` (shows marks; replace) |
| 12 | Proof that Akçay Palet may use "EPAL" | Products copy ("EUR/EPAL ölçü standardı") | Licence document | Copy unchanged; see report |

## Pine texture

`public/textures/pine-boards.webp` (colour) and `pine-boards-data.webp` (R = height, G = roughness) hold six real boards, cut from the photo in the owner's `Akcay-Palet-Studio.html`. Rebuild them with `python3 scripts/build-pine-textures.py <photo> public/textures`. Every board and block in 3D takes its own cut, stretch and mirroring from this atlas.
