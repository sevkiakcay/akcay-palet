# Cinematic 3D & Motion: report

Branch: `feat/3d-cinematic-experience`, merged into `master` through PR #11 (after the logo branch, PR #10). Deployment depends on the hosting setup and has not been done from this work.
Media specifications and the list of missing assets: [docs/media/README.md](media/README.md).

## 1. Dependency compatibility

| Package | Version | Notes |
|---|---|---|
| next | 16.5.0 (Turbopack) | `next/dynamic` with `ssr:false` for every 3D stage |
| react / react-dom | 19.2.4 | @react-three/fiber 9 requires `react >=19 <19.4`. **Do not upgrade React to 19.4+ before fiber does.** |
| three | 0.186.1 | `@types/three` is pinned to `~0.186.0` to match. The 0.187 types were ahead of the runtime. |
| @react-three/fiber | 9.8.2 | Peer: three ≥ 0.156 ✓ |
| @react-three/drei | 10.7.9 | Peer: fiber ^9, three ≥ 0.159 ✓. Its `<Html>` is not used: it throws on unmount under React 19, so labels are projected by hand. |
| gsap (+ ScrollTrigger) | 3.15.1 | Already used by every section. Reused for the hero timeline and the production story. |
| lenis | 1.3.30 | Smooth scroll, existing |
| next-intl | 4.14.9 | 8 locales (tr default, ar RTL). All new copy is in `messages/*.json`. |

- `npm audit`: 0 vulnerabilities.
- Framer Motion and image-sequence components: none in the repo. GSAP is the only animation engine, so nothing was added.
- Known harmless warning: three 0.186 deprecates `THREE.Clock`, which fiber 9 still uses (console warning only).

## 2. Plan and priority (commercial impact × risk × dependency)

1. **Performance first** (LCP, bytes): everything else adds weight.
2. **Hero** (first impression, brand), **configurator → quote** (direct conversion).
3. **Production story** (trust in manufacturing capability).
4. **CTAs**, **media architecture** (unblocks real footage later), **documentation**.

## 3. What was built

### Earlier commits on this branch
- Procedural pallet with real Workshop geometry, wood materials, nails and studio lighting.
- 8-second assembly hero with Skip/Replay. Copy and CTAs are usable from the first paint.
- 3D configurator with orbit, zoom, exploded view, dimension callouts, standard and CP presets, sliders, and a quote deep link.
- Scroll-driven production story.
- Capability gating: reduced motion, Save-Data, no WebGL, and software rendering all fall back to the still image.

### This round
- **Performance**
  - Turkish latin-ext font subsets: Inter 85 → 15 KB, Space Grotesk and Geist Mono similar.
  - Dropped Space Grotesk's Vietnamese faces, which Chrome fetched for ü/ö.
  - Responsive AVIF/WebP still (`<StudioStill>`): 11 KB on phones instead of 83 KB, preloaded as the LCP image.
  - Arabic font switched to `font-display: optional`, which removed a 0.1 CLS.
- **Hero**
  - Brand reveal ("AKÇAY PALET · 1200 × 800 mm") as the orbit settles, on wide screens.
  - On phones the pallet gets its own band above the copy, with centred framing, so the copy never overlaps it.
  - Skip button stays on screen during the intro.
  - Letterbox bars appear on wide screens only.
- **Production story**: 8 chapters.
  - The chapters: sourcing (log pile), timber preparation (stickered stack), cutting (saw, sawdust), assembly, heat treatment (kiln, heat particles, ≥ 56 °C · ≥ 30 min readout), inspection (scan plane, dimensions), warehouse (racking, floor marks), shipping (stack loaded into a container).
  - A visible label says what the visitor sees: "Temsili 3D animasyon", "Temsili görsel" or "Tesisimizden görüntü".
  - Per-chapter footage slots play only in view (`ViewportVideo`).
  - The section ends with CTAs.
- **Configurator**
  - Construction choice: block (4-way) or stringer (2-way, the Workshop "kz" build).
  - Wood species: çam, ladin, kavak, kayın. Colour follows the Workshop's wood table.
  - Component legend from the bill of materials. Picking a part kind highlights it in 3D and fades the rest.
  - The quote link carries the full construction to the Workshop.
- **CTAs**
  - Request a Quote: hero, products, header, sticky bar.
  - Explore Products: new, products section → `/products`.
  - Custom Pallet Solutions: new, end of the story → Pallet Workshop.
  - Contact Sales: new, end of the story → `#iletisim`.
  - Discover Production: hero.
  - The configurator's "quote this pallet" link.
- **Media architecture**
  - Typed manifest (`VideoAsset` with WebM, MP4, poster and `source`; `ModelAsset` with Draco and KTX2).
  - Self-hosted Draco and Basis decoders (`npm run sync:decoders`).
  - GLB loader wired for both.
  - Specs and missing-asset list in `docs/media/README.md`.

No certification marks are shown, and there are no load-capacity claims. Load is a customer input sent with the quote ("yaklaşık N kg").

## 4. Measurements

Lighthouse 12 runs locally on a production build. Mobile uses simulated slow 4G and 4× CPU. The headless Chromium has software WebGL only, so these figures are for the **still-image path**. The live 3D path can only be measured on real devices.

| | Baseline `50ca44e` | Start of this round `3186d57` | Now |
|---|---|---|---|
| Mobile performance, tr | 73–80 | 74–77 | **78–80** |
| Mobile LCP, tr | 4.0–4.6 s | 4.5 s | **4.2 s** |
| Mobile TBT, tr | 245–300 ms | 210–280 ms | 200–240 ms |
| Mobile CLS, tr / ar / ru | 0.001 / 0.007 / – | – / 0.165 / – | **0.001 / 0 / 0.03** |
| Mobile page weight, tr | 1575 KB | 598 KB | **445 KB** |
| Desktop performance / LCP | 99 / ~0.9 s | 99 | **99 / 0.9 s** |
| Accessibility / Best practices / SEO | 98 / 100 / 92 | 99 / 100 / 92 | **99 / 100 / 92** |

- **SEO 92** is only because the local build's canonical points to `akcaypalet.com` while the test host is `localhost`. Canonical, hreflang (9), JSON-LD, sitemap and URLs are unchanged.
- **LCP is still above 2.5 s on simulated mobile**, and performance is below 90.
  - The image itself arrives early (preloaded, 11 KB).
  - What remains is render delay: the framework JS has to execute, about 100 KB gzip for React and Next before any site code.
  - Further steps are listed in §6.

## 5. QA performed

- `npm run lint`, `npm run typecheck` and `npm run build` pass.
- 8 locales × iPhone 13 / 820 px tablet / 1440 px desktop: HTTP 200, no console or page errors, no horizontal overflow, exactly one `h1`, 8 chapters plus the illustrative label, no broken images, no untranslated keys, canonical, hreflang and JSON-LD present.
- Real-time 3D with software WebGL (`NEXT_PUBLIC_ALLOW_SOFTWARE_WEBGL=1` build):
  - hero intro and brand reveal on desktop, RTL and four phone sizes;
  - all 8 story chapters;
  - configurator with stringer, kayın and highlight, in LTR, RTL and mobile.
- Reduced motion: still image, settled chapter states, no autoplay.
- Browsers:
  - Chromium: everything above.
  - Firefox 1543 (Playwright build): home page tr desktop and mobile, ar mobile. No errors, no overflow, AVIF still served.
  - WebKit 2359 (Playwright build, Linux): tr desktop and mobile pass. The ar page crashed once while scrolling, then loaded and scrolled cleanly on three reruns. This looks like a flaky headless WebKit-on-Linux issue but is not proven.
  - **Not tested**: real Safari on macOS and iOS, real Android Chrome, and the GPU 3D path on any real device. Please check these on hardware before release.

## 6. Limitations and next steps

1. **Real footage and models**: none exist yet. See the asset table in `docs/media/README.md`. All visuals are labelled illustrative until real footage is added.
2. **EPAL wording**: the products copy says "EUR/EPAL ölçü standardı". "EPAL" is a licensed mark. Keep it only if Akçay Palet holds an EPAL licence; otherwise say "EUR ölçüsü (1200 × 800 mm)". Not changed without the owner's confirmation.
3. **OG image**: `hero-og.jpg` shows certification-style marks. Replace it with a render (owner approval pending).
4. **Mobile LCP to 2.5 s**: next options are:
   - load GSAP and Lenis on demand instead of in the initial bundle (about 40 KB gzip; every section imports GSAP today);
   - trim next-intl's message formatter from the client bundle;
   - serve from a CDN edge.
   The expected gain is about 0.3–0.6 s on simulated 4G. Real-device field data (CrUX) after launch is the better guide.
5. **Cyrillic and Greek**: these still use the full fontsource subsets, with `swap`. Russian CLS is 0.03, which is acceptable.
6. **3D on real devices**: frame rate and battery on mid-range Android need a field check. The stages render on demand and stop off screen. DPR is capped at 2.

## 7. How to run

```bash
npm install
npm run dev                                         # http://localhost:3000
npm run check                                       # lint + types + build
NEXT_PUBLIC_ALLOW_SOFTWARE_WEBGL=1 npm run build    # headless visual tests with 3D
npm run sync:decoders                               # after upgrading three
```
