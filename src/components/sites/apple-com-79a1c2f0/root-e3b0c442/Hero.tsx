"use client";

import dynamic from "next/dynamic";
import {
  Fragment,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useLocale, useTranslations } from "next-intl";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { isRtl, type Locale } from "@/i18n/routing";
import { capability } from "@/lib/three/capability";
import { cn } from "@/lib/utils";
import { StudioStill } from "@/components/three/StudioStill";
import { ViewportVideo } from "@/components/media/ViewportVideo";
import { MEDIA } from "@/lib/three/media-manifest";
import type {
  HeroIntroControl,
  HeroIntroState,
} from "@/components/three/HeroAssembly";

gsap.registerPlugin(ScrollTrigger);

const HeroAssembly = dynamic(() => import("@/components/three/HeroAssembly"), {
  ssr: false,
});

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const DESKTOP = "(min-width: 1024px)";

function subscribeDesktop(onChange: () => void) {
  const mq = window.matchMedia(DESKTOP);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

type Stage = "still" | "loading" | "live";

export function Hero() {
  const t = useTranslations("Hero");
  const tc = useTranslations("Common");
  const tp = useTranslations("Process");
  const rtl = isRtl(useLocale() as Locale);
  const sectionRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const controlRef = useRef<HeroIntroControl | null>(null);
  const [stage, setStage] = useState<Stage>("still");
  const [intro, setIntro] = useState<HeroIntroState | null>(null);
  const [revealed, setRevealed] = useState(false);
  // Ambient footage behind the copy: mounted after load so it never competes with the LCP image, and kept
  // invisible until frames are playing, so no poster flash and nothing for reduced motion or Save-Data.
  const [backdrop, setBackdrop] = useState<"off" | "mounted" | "playing">(
    "off",
  );
  // Desktop: the pallet sits beside the copy. Phones/tablets: in its own band above it.
  const desktop = useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(DESKTOP).matches,
    () => false,
  );

  // The 3D intro is an enhancement: start it once the page is idle, and only where it will run well.
  useEffect(() => {
    if (capability() !== "ok") return;
    const start = () => setStage((s) => (s === "still" ? "loading" : s));
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(start, { timeout: 2000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(start, 600);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    if (!MEDIA.heroBackdrop || window.matchMedia(REDUCED_MOTION).matches)
      return;
    if (
      (navigator as Navigator & { connection?: { saveData?: boolean } })
        .connection?.saveData
    )
      return;
    const mount = () => setBackdrop((b) => (b === "off" ? "mounted" : b));
    // `typeof` rather than `in`: `in window` narrows `window` to `never` in the fallback branch.
    const hasIdle = typeof window.requestIdleCallback === "function";
    let idle = 0;
    const onLoad = () => {
      idle = hasIdle
        ? window.requestIdleCallback(mount, { timeout: 2500 })
        : window.setTimeout(mount, 800);
    };
    if (document.readyState === "complete") onLoad();
    else window.addEventListener("load", onLoad, { once: true });
    return () => {
      window.removeEventListener("load", onLoad);
      if (hasIdle) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
    };
  }, []);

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
      {backdrop !== "off" && MEDIA.heroBackdrop && (
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-0 transition-opacity duration-[1600ms] ease-out",
            backdrop === "playing" ? "opacity-100" : "opacity-0",
          )}
        >
          <ViewportVideo
            asset={MEDIA.heroBackdrop}
            noPoster
            onPlaying={() => setBackdrop("playing")}
            className="opacity-45 lg:opacity-55"
          />
          {/* Keeps the copy side dark enough to read, and blends the footage into the next section. */}
          <div className="absolute inset-0 bg-gradient-to-b from-graphite/70 via-graphite/40 to-graphite lg:bg-gradient-to-r lg:from-graphite lg:via-graphite/75 lg:to-graphite/35 rtl:lg:bg-gradient-to-l" />
          <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-graphite to-transparent" />
        </div>
      )}
      {backdrop === "playing" && MEDIA.heroBackdrop?.source === "concept" && (
        <p className="pointer-events-none absolute start-4 bottom-4 z-30 rounded-sm bg-black/40 px-2 py-1 text-[11px] text-ivory/60 backdrop-blur-sm">
          {tp("badge.concept")}
        </p>
      )}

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
        <StudioStill
          sizes="(min-width: 1024px) min(41vw, 760px), min(76vw, 500px)"
          fetchPriority="high"
          className={cn(
            "absolute top-1/2 left-1/2 h-auto max-h-[88%] w-auto max-w-[min(80vw,520px)] -translate-x-1/2 -translate-y-1/2 transition-opacity duration-700 ease-precise select-none",
            "lg:top-[54%] lg:left-[70%] lg:max-h-none lg:w-[min(41vw,760px)] lg:max-w-none rtl:lg:left-[30%]",
            stage === "live" ? "opacity-0" : "opacity-100",
          )}
        />
        {stage !== "still" && (
          <HeroAssembly
            label={t("canvasLabel")}
            rtl={rtl}
            framing={desktop ? "side" : "center"}
            controlRef={controlRef}
            onReady={() => setStage("live")}
            onState={setIntro}
            onReveal={setRevealed}
            onContextLost={() => {
              setStage("still");
              setIntro(null);
              setRevealed(false);
            }}
          />
        )}
        {/* Brand reveal under the finished pallet (wide screens; on phones the headline sits right below it).
            Decorative: the heading already names the company. */}
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-[76%] left-[70%] hidden -translate-x-1/2 flex-col items-center gap-2 transition duration-700 ease-precise select-none lg:flex rtl:left-[30%]",
            stage === "live" && revealed
              ? "translate-y-0 opacity-100"
              : "translate-y-2 opacity-0",
          )}
        >
          <span
            className={cn(
              "h-px w-24 origin-center bg-industrial transition-transform delay-150 duration-700 ease-precise lg:w-40",
              stage === "live" && revealed ? "scale-x-100" : "scale-x-0",
            )}
          />
          <span className="font-heading text-[13px] font-semibold tracking-[0.42em] text-ivory/90 lg:text-[15px]">
            AKÇAY PALET
          </span>
          <span className="font-mono text-[10px] tracking-[0.18em] text-ivory/45 [direction:ltr]">
            1200 × 800 mm
          </span>
        </div>
      </div>

      {/* Keeps the copy legible where it overlaps the stage. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-linear-to-t from-graphite via-graphite/55 via-45% to-transparent to-75% lg:bg-linear-to-r lg:via-graphite/40 lg:via-35% lg:to-55% rtl:lg:bg-linear-to-l"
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

      {/* Skip/replay sits on the stage band's corner on phones, so it's on screen while the intro plays. */}
      {stage === "live" && intro && (
        <button
          type="button"
          onClick={() =>
            intro === "playing"
              ? controlRef.current?.skip()
              : controlRef.current?.replay()
          }
          className="absolute end-4 top-[calc(100px_+_clamp(150px,34svh,340px)_-_2.75rem)] z-40 flex items-center gap-2 lg:top-auto lg:bottom-4 rounded-full bg-black/45 px-4 py-2 text-[12px] font-medium text-white backdrop-blur-sm transition duration-200 hover:bg-black/65 active:scale-95"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-3.5 w-3.5 rtl:-scale-x-100"
            aria-hidden
            fill="currentColor"
          >
            {intro === "playing" ? (
              <path d="M5 5.5v13l8.5-6.5L5 5.5Zm9 0v13l8.5-6.5L14 5.5Z" />
            ) : (
              <path d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7Z" />
            )}
          </svg>
          {intro === "playing" ? t("skip") : t("replay")}
        </button>
      )}
    </section>
  );
}
