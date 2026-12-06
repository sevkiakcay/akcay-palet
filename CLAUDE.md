@AGENTS.md

# Akcay Palet — Proje Özeti

Palet üreticisi web sitesi (akcaypalet.com).

## Stil & Teknoloji

| Katman | Araç |
|---|---|
| Framework | Next.js 16.3, React 19, TypeScript strict |
| Styling | Tailwind CSS v4 + shadcn/ui + `cn()` |
| Animasyon | GSAP (`use-gsap` hook), CSS scroll-driven, Lenis smooth scroll |
| 3D | Three.js (palet konfigurator) |
| i18n | next-intl — tr (default `/`), en, de, fr, it, el, ru, ar |
| Renk | OKLCH custom props; bakir primary `oklch(0.5 0.14 40)` |
| Font | Inter Variable, Space Grotesk (heading), Geist Mono, Noto Sans Arabic — self-hosted |

## Dosya Haritasi

- `src/app/[locale]/` — sayfalar: anasayfa, products, pallet-workshop
- `src/app/globals.css` — tum CSS tokenlari, animasyonlar, sinematik efektler
- `src/components/sites/apple-com-*/` — ana site sectionlari (Hero, Header, Footer, WhyUs vb.)
- `src/components/pallet-workshop/` — 3D palet konfigurator
- `src/components/ui/` — shadcn primitives
- `src/lib/pallet/model.ts` — geometri/BOM (pure math, UI-free)
- `src/lib/contact.ts` — WhatsApp, telefon, email (tek kaynak)
- `src/i18n/routing.ts` — locale'ler ve lokalize URL'ler
- `messages/*.json` — ceviriler (hardcode string yasak)

## Stil Kurallari

- Renkler `globals.css` `:root` icerisinde OKLCH custom property olarak
- Animasyon: `reveal-item`, `reveal-line`, `reveal-image`, `draw-x` + `<Reveal>` component
- Sinematik: `.film-grain`, `.light-sweep`, `.frame-open`, `.letterbox-*`
- Easing: `--motion-ease: cubic-bezier(0.16, 1, 0.3, 1)`
- RTL (Arapca) destegi var, `prefers-reduced-motion` her yerde
- Tum metinler `messages/*.json` uzerinden — asla hardcode
