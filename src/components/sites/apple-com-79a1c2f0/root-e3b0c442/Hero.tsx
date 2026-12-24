"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { isRtl, type Locale } from "@/i18n/routing";
import { ScrollFilm, type ScrollFilmControl } from "@/components/media/ScrollFilm";
import { MEDIA } from "@/lib/three/media-manifest";

gsap.registerPlugin(ScrollTrigger);

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

/**
 * Scroll-driven hero. The section is taller than the screen and its content is
 * pinned with `position: sticky`, so the page scrolls natively (no
 * scroll-jacking) while the extra height scrubs the film. The copy
 * makes way for the shot: full-bleed on wide screens, and on phones the film
 * band grows to the middle of the screen.
 */
export function Hero() {
  const t = useTranslations("Hero");
  const tc = useTranslations("Common");
  const rtl = isRtl(useLocale() as Locale);
  const sectionRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const tp = useTranslations("Process");
  const film = MEDIA.heroFilm;
  const pinRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const badgeRef = useRef<HTMLParagraphElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const filmRef = useRef<ScrollFilmControl | null>(null);
  const [still, setStill] = useState(!film);
  const showStill = useCallback(() => setStill(true), []);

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
        .from("[data-hero-subtitle]", { y: 22, duration: 0.8, ease: "power3.out" }, "-=0.75")
        .from("[data-hero-cta] > *", { y: 16, duration: 0.7, ease: "power3.out", stagger: 0.08 }, "-=0.6")
        .from("[data-hero-spec] > *", { autoAlpha: 0, x: rtl ? 12 : -12, duration: 0.6, stagger: 0.12 }, 1.4);
    }, section);

    return () => ctx.revert();
  }, [rtl]);

  // Scroll → film. The distance is the section's extra height, set in CSS per layout.
  useEffect(() => {
    const section = sectionRef.current;
    const pin = pinRef.current;
    const content = contentRef.current;
    const scrim = scrimRef.current;
    const stage = stageRef.current;
    if (still || !section || !pin || !content || !scrim || !stage) return;
    if (window.matchMedia(REDUCED_MOTION).matches) return;

    // On short phones the pinned block is taller than the screen: pin it by its bottom edge, so all of it can be reached.
    const place = () => pin.style.setProperty("--pin-top", `${Math.min(0, window.innerHeight - pin.offsetHeight)}px`);
    const observer = new ResizeObserver(place);
    observer.observe(pin);

    const mm = gsap.matchMedia();
    const range = {
      trigger: section,
      start: () => `top+=${Math.max(0, pin.offsetHeight - window.innerHeight)} top`,
      end: "bottom bottom",
      invalidateOnRefresh: true,
    };
    const scrub = (self: ScrollTrigger) => filmRef.current?.setProgress(self.progress);
    const trigger = ScrollTrigger.create({ ...range, onUpdate: scrub, onRefresh: scrub });
    mm.add("(min-width: 1024px)", () => {
      gsap
        .timeline({ defaults: { ease: "none" }, scrollTrigger: { ...range, scrub: 0.4 } })
        .to(content, { yPercent: -14, opacity: 0, duration: 0.22, ease: "power1.in" }, 0.08)
        .to(scrim, { opacity: 0.25, duration: 0.3 }, 0.1)
        .set(content, { pointerEvents: "none" }, 0.28)
        .to({}, { duration: 0.6 }, 0.4);
    });
    // Below lg the band grows out of its slot to the middle of the screen. Transforms only, so the canvas is not resized
    // on the way; the sides run off screen and the band slides along to keep the craftsman in view.
    mm.add("(max-width: 1023.98px)", () => {
      const HEADER = 48;
      const grow = () => Math.min(2.2, Math.max(1.15, (window.innerHeight * 0.68) / stage.offsetHeight));
      const rise = () => (HEADER + window.innerHeight) / 2 - (stage.offsetTop + stage.offsetHeight / 2) + Math.max(0, pin.offsetHeight - window.innerHeight);
      // The band is wider than the screen once grown: first centre the nail gun, at the end the gun and the stamp together.
      const pan = (focus: number) => () => (0.5 - focus) * grow() * stage.offsetWidth;
      const tl = gsap
        .timeline({ defaults: { ease: "none" }, scrollTrigger: { ...range, scrub: 0.2 } })
        .to(content, { y: 40, opacity: 0, duration: 0.2 }, 0.04)
        .set(content, { pointerEvents: "none" }, 0.24)
        .to([scrim, "[data-hero-glow]"], { opacity: 0, duration: 0.3 }, 0.06)
        .to(stage, { scale: grow, y: rise, x: pan(0.42), duration: 0.36, ease: "power1.inOut" }, 0.08)
        .to("[data-hero-fade]", { opacity: 1, duration: 0.3 }, 0.1)
        .to(stage, { x: pan(0.56), duration: 0.5, ease: "sine.inOut" }, 0.44)
        .to({}, { duration: 0.06 }, 0.94);
      if (badgeRef.current) tl.to(badgeRef.current, { y: () => rise() + ((grow() - 1) * stage.offsetHeight) / 2, duration: 0.36, ease: "power1.inOut" }, 0.08);
    });
    return () => {
      observer.disconnect();
      trigger.kill();
      mm.revert();
    };
  }, [still]);

  const titleWords = t("title").split(" ");
  const spec = [t("annotations.size"), t("annotations.heat"), t("annotations.custom")];

  return (
    <section ref={sectionRef} id="ahsap-palet" className="relative bg-graphite text-ivory">
      <div ref={pinRef} className="film-grain sticky! top-[var(--pin-top,0px)] flex min-h-[100svh] flex-col overflow-hidden">
        {/* Studio floor glow behind the pallet. */}
        <div
          data-hero-glow
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(55%_42%_at_50%_34%,rgba(214,150,96,0.13),transparent_72%)] lg:bg-[radial-gradient(42%_55%_at_70%_56%,rgba(214,150,96,0.13),transparent_72%)] rtl:lg:bg-[radial-gradient(42%_55%_at_30%_56%,rgba(214,150,96,0.13),transparent_72%)]"
        />

        {/* Below lg the stage is a fixed-height band between the header and the copy (in flow, so the copy never
          sits on the pallet, even on short phones, and the copy is top-aligned under it, so a late web font
          can't move it); from lg up it fills the section behind the copy. */}
        <div
          ref={stageRef}
          className="relative mt-[100px] h-[min(56.25vw,31svh)] shrink-0 md:max-lg:h-[min(56.25vw,44svh)] lg:absolute lg:inset-0 lg:mt-0 lg:h-auto"
        >
          {film && (
            // Never mirror it: the stamp on the block has to stay readable.
            <ScrollFilm film={film} controlRef={filmRef} onUnavailable={showStill} rtl={rtl} />
          )}
          {/* Fades the band into the page below it on phones. */}
          <div aria-hidden className="pointer-events-none absolute inset-x-0 -bottom-px h-1/3 bg-linear-to-t from-graphite from-2% to-transparent lg:hidden" />
          <div
            data-hero-fade
            aria-hidden
            className="pointer-events-none absolute inset-x-0 -top-px h-1/6 bg-linear-to-b from-graphite from-3% to-transparent opacity-0 lg:hidden"
          />
        </div>

        {/* Keeps the copy legible where it overlaps the stage. */}
        <div
          ref={scrimRef}
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-linear-to-t from-graphite via-graphite/55 via-45% to-transparent to-75% lg:bg-linear-to-r lg:via-graphite/75 lg:via-42% lg:to-70% rtl:lg:bg-linear-to-l"
        />
        {/* Cinematic bars on wide screens only: on phones the section's height follows the copy, so a bar pinned
          to its bottom edge would move whenever a web font changes how the copy wraps. */}
        <div aria-hidden className="letterbox letterbox-top max-lg:hidden" />
        <div aria-hidden className="letterbox letterbox-bottom max-lg:hidden" />

        <div
          ref={contentRef}
          // The faded copy stays in the tab order: focusing a button there brings the opening shot back.
          onFocus={(e) => {
            if (e.target.matches(":focus-visible") && Number(getComputedStyle(e.currentTarget).opacity) < 0.9) window.scrollTo({ top: 0 });
          }}
          className="relative z-20 mx-auto flex w-full max-w-[1200px] flex-1 flex-col justify-start px-6 pt-4 pb-6 lg:justify-center lg:px-10 lg:pt-[140px] lg:pb-24"
        >
          <div className="max-w-[560px]">
            {/* Fixed line height: with `normal` the line box follows the font's metrics and grows when a web font (e.g. Noto Sans Arabic) swaps in, moving the headline. */}
            <p className="text-[11px] leading-4 font-semibold tracking-[0.3em] text-ivory/60 uppercase md:text-[12px]">Akçay Palet</p>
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
            <p data-hero-subtitle className="mt-5 max-w-[460px] text-[16px] leading-relaxed text-ivory/75 md:text-[18px]">
              {t("subtitle")}
            </p>
            <div data-hero-cta className="mt-6 flex flex-wrap items-center gap-3 md:mt-9 text-[15px] font-medium">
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
            <ul data-hero-spec className="mt-6 flex flex-wrap gap-x-6 gap-y-2 md:mt-10 font-mono text-[11px] tracking-[0.12em] text-ivory/60 uppercase">
              {spec.map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <span aria-hidden className="h-1 w-1 rounded-full bg-industrial" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Says what the picture is; on the band's corner on phones, the bottom corner on wide screens. */}
        {film?.source === "concept" && (
          <p
            ref={badgeRef}
            className="absolute end-4 top-[calc(100px_+_min(56.25vw,31svh)_-_2.75rem)] md:max-lg:top-[calc(100px_+_min(56.25vw,44svh)_-_2.75rem)] z-40 rounded-full bg-black/45 px-3 py-1.5 text-[11px] font-medium text-white/85 backdrop-blur-sm lg:top-auto lg:bottom-4"
          >
            {tp("badge.concept")}
          </p>
        )}
      </div>
      {/* Scroll distance of the film: about 15 px per frame on wide screens, 8 px on phones. */}
      {!still && <div aria-hidden className="hidden h-[130svh] motion-safe:block lg:h-[190svh]" />}
    </section>
  );
}
