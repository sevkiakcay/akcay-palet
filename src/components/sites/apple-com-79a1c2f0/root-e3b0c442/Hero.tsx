"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { isRtl, type Locale } from "@/i18n/routing";
import { HeroFilm } from "@/components/media/HeroFilm";
import { MEDIA } from "@/lib/three/media-manifest";

gsap.registerPlugin(ScrollTrigger);

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
export function Hero() {
  const t = useTranslations("Hero");
  const tc = useTranslations("Common");
  const rtl = isRtl(useLocale() as Locale);
  const sectionRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const tp = useTranslations("Process");
  const film = MEDIA.heroFilm;
  const [filmPlaying, setFilmPlaying] = useState(false);
  const [filmPaused, setFilmPaused] = useState(false);

  useEffect(() => {
    if (window.matchMedia(REDUCED_MOTION).matches) return;
    const section = sectionRef.current;
    const content = contentRef.current;
    if (!section || !content) return;

    const ctx = gsap.context(() => {
      // Movement only, no fading: headline and CTAs are readable and clickable from the first paint.
      const tl = gsap.timeline({ delay: 0.15 });
      // Words tip up into place from a slight 3D tilt; transforms only, so the text stays readable for LCP.
      tl.from("[data-hero-title] .word", {
        y: "0.45em",
        rotateX: -38,
        transformPerspective: 700,
        transformOrigin: "50% 100%",
        duration: 1.1,
        ease: "expo.out",
        stagger: 0.06,
      })
        .from(
          "[data-hero-subtitle]",
          { y: 22, duration: 0.8, ease: "power3.out" },
          "-=0.75",
        )
        .from(
          "[data-hero-cta] > *",
          { y: 16, duration: 0.7, ease: "power3.out", stagger: 0.08 },
          "-=0.6",
        )
        .from(
          "[data-hero-spec] > *",
          { autoAlpha: 0, x: rtl ? 12 : -12, duration: 0.6, stagger: 0.12 },
          1.4,
        );

      ScrollTrigger.create({
        trigger: section,
        start: "top top",
        end: "bottom top",
        scrub: true,
        onUpdate: (self) => {
          gsap.set(content, { y: self.progress * 110 });
          if (stageRef.current)
            gsap.set(stageRef.current, { y: self.progress * -50 });
        },
      });
    }, section);

    return () => ctx.revert();
  }, [rtl]);

  const titleWords = t("title").split(" ");
  const spec = [
    t("annotations.size"),
    t("annotations.heat"),
    t("annotations.custom"),
  ];

  return (
    <section
      ref={sectionRef}
      id="ahsap-palet"
      className="film-grain relative flex min-h-[100svh] flex-col overflow-hidden bg-graphite text-ivory"
    >
      {/* Studio floor glow behind the pallet. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(55%_42%_at_50%_34%,rgba(214,150,96,0.13),transparent_72%)] lg:bg-[radial-gradient(42%_55%_at_70%_56%,rgba(214,150,96,0.13),transparent_72%)] rtl:lg:bg-[radial-gradient(42%_55%_at_30%_56%,rgba(214,150,96,0.13),transparent_72%)]"
      />

      {/* Below lg the stage is a fixed-height band between the header and the copy (in flow, so the copy never
          sits on the pallet, even on short phones, and the copy is top-aligned under it, so a late web font
          can't move it); from lg up it fills the section behind the copy. */}
      <div
        ref={stageRef}
        className="relative mt-[100px] h-[clamp(150px,34svh,340px)] shrink-0 lg:absolute lg:inset-0 lg:mt-0 lg:h-auto"
      >
        {film && (
          <HeroFilm
            film={film}
            sizes="100vw"
            paused={filmPaused}
            onPlayingChange={setFilmPlaying}
            // RTL puts the copy on the right, where the craftsman works: mirror the shot on wide screens.
            className="rtl:lg:-scale-x-100"
          />
        )}
        {/* Fades the band into the page below it on phones. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-linear-to-t from-graphite to-transparent lg:hidden"
        />
      </div>

      {/* Keeps the copy legible where it overlaps the stage. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-linear-to-t from-graphite via-graphite/55 via-45% to-transparent to-75% lg:bg-linear-to-r lg:via-graphite/60 lg:via-38% lg:to-62% rtl:lg:bg-linear-to-l"
      />
      {/* Cinematic bars on wide screens only: on phones the section's height follows the copy, so a bar pinned
          to its bottom edge would move whenever a web font changes how the copy wraps. */}
      <div aria-hidden className="letterbox letterbox-top max-lg:hidden" />
      <div aria-hidden className="letterbox letterbox-bottom max-lg:hidden" />

      <div
        ref={contentRef}
        className="relative z-20 mx-auto flex w-full max-w-[1200px] flex-1 flex-col justify-start px-6 pt-4 pb-28 lg:justify-center lg:px-10 lg:pt-[140px] lg:pb-24"
      >
        <div className="max-w-[560px]">
          {/* Fixed line height: with `normal` the line box follows the font's metrics and grows when a web font (e.g. Noto Sans Arabic) swaps in, moving the headline. */}
          <p className="text-[11px] leading-4 font-semibold tracking-[0.3em] text-ivory/60 uppercase md:text-[12px]">
            Akçay Palet
          </p>
          <h1
            data-hero-title
            className="font-heading mt-5 text-[clamp(40px,6.6vw,92px)] leading-[0.98] font-bold tracking-[-0.03em] [text-shadow:0_2px_30px_rgba(0,0,0,0.45)]"
          >
            {titleWords.map((word, i) => (
              // The space sits between the spans: trailing whitespace inside an inline-block collapses.
              <Fragment key={i}>
                <span className="word inline-block">{word}</span>
                {i < titleWords.length - 1 && " "}
              </Fragment>
            ))}
          </h1>
          <p
            data-hero-subtitle
            className="mt-5 max-w-[460px] text-[16px] leading-relaxed text-ivory/75 md:text-[18px]"
          >
            {t("subtitle")}
          </p>
          <div
            data-hero-cta
            className="mt-9 flex flex-wrap items-center gap-3 text-[15px] font-medium"
          >
            <a
              href="#iletisim"
              className="rounded-full bg-primary px-7 py-3.5 text-primary-foreground transition duration-300 hover:bg-primary/90 active:scale-[0.97]"
            >
              {tc("quote")}
            </a>
            <a
              href="#uretim-sureci"
              className="rounded-full border border-ivory/25 bg-white/5 px-7 py-3.5 text-ivory backdrop-blur-sm transition duration-300 hover:border-ivory/50 hover:bg-white/10 active:scale-[0.97]"
            >
              {tc("explore")}
            </a>
          </div>
          <ul
            data-hero-spec
            className="mt-10 flex flex-wrap gap-x-6 gap-y-2 font-mono text-[11px] tracking-[0.12em] text-ivory/60 uppercase"
          >
            {spec.map((item) => (
              <li key={item} className="flex items-center gap-2">
                <span
                  aria-hidden
                  className="h-1 w-1 rounded-full bg-industrial"
                />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Label and pause control sit on the film band's corner on phones and at the bottom corner on wide screens. */}
      {film && (
        <div className="absolute end-4 top-[calc(100px_+_clamp(150px,34svh,340px)_-_2.75rem)] z-40 flex items-center gap-2 lg:top-auto lg:bottom-4">
          {film.source === "concept" && (
            <p className="rounded-full bg-black/45 px-3 py-1.5 text-[11px] font-medium text-white/85 backdrop-blur-sm">
              {tp("badge.concept")}
            </p>
          )}
          {filmPlaying && (
            <button
              type="button"
              onClick={() => setFilmPaused((p) => !p)}
              aria-label={filmPaused ? t("play") : t("pause")}
              title={filmPaused ? t("play") : t("pause")}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm transition duration-200 hover:bg-black/65 active:scale-95"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-3.5 w-3.5"
                aria-hidden
                fill="currentColor"
              >
                {filmPaused ? (
                  <path d="M7 4.5v15l12-7.5-12-7.5Z" />
                ) : (
                  <path d="M6 4.5h4v15H6zm8 0h4v15h-4z" />
                )}
              </svg>
            </button>
          )}
        </div>
      )}
    </section>
  );
}
