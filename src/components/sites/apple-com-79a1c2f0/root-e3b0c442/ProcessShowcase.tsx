"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useInView } from "@/hooks/use-in-view";
import { capability } from "@/lib/three/capability";
import { MEDIA } from "@/lib/three/media-manifest";
import { cn } from "@/lib/utils";
import type { StoryProgress } from "@/components/three/ProductionStage";

gsap.registerPlugin(ScrollTrigger);

const ProductionStage = dynamic(() => import("@/components/three/ProductionStage"), { ssr: false });

type Step = { title: string; desc: string };

const CHAPTERS = 6;
const MEDIA_KEYS = ["timber", "cutting", "assembly", "treatment", "inspection", "logistics"] as const;
/** With reduced motion the stage jumps to one settled moment per chapter instead of following the scroll. */
const SETTLED_T = [0.6, 1.6, 2.95, 3.6, 4.6, 5.95];
const HEAT_CHAPTER = 3;
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const NEAR_VIEWPORT: IntersectionObserverInit = { threshold: 0, rootMargin: "600px 0px" };
const STILL = "/cinematic/hero/hero-studio.webp";

function subscribeReducedMotion(onChange: () => void) {
  const mq = window.matchMedia(REDUCED_MOTION);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/**
 * "Üretim Sürecimiz" as a scroll-driven story: six chapters of text on one
 * side, a sticky 3D stage on the other (above them on phones) that follows
 * the scroll from the timber stack through cutting, assembly, heat
 * treatment and inspection to the shipping stack. The chapters are an
 * ordered list, readable without the stage; the stage only renders while
 * on screen and keeps animating on its own only during the saw and kiln.
 */
export function ProcessShowcase() {
  const t = useTranslations("Process");
  const steps = t.raw("steps") as Step[];
  const checkpoints = t.raw("checkpoints") as string[];
  const sectionRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const progress = useRef<StoryProgress>({ t: 0 });
  const invalidateRef = useRef<(() => void) | null>(null);
  const [active, setActive] = useState(0);
  const [stage, setStage] = useState<"still" | "live" | "failed">("still");
  const { ref: stageRef, inView: nearViewport } = useInView<HTMLDivElement>(NEAR_VIEWPORT);
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, () => window.matchMedia(REDUCED_MOTION).matches, () => false);
  const canRun3D = useSyncExternalStore(
    subscribeReducedMotion,
    () => {
      const cap = capability();
      return cap === "ok" || cap === "reduced-motion";
    },
    () => false,
  );
  const live = canRun3D && nearViewport && stage !== "failed";
  const video = MEDIA.process[MEDIA_KEYS[active]];

  useEffect(() => {
    const list = listRef.current;
    const section = sectionRef.current;
    if (!list || !section) return;
    const ctx = gsap.context(() => {
      ScrollTrigger.create({
        trigger: list,
        start: "top 62%",
        end: "bottom 62%",
        scrub: reducedMotion ? false : 0.6,
        onUpdate: (self) => {
          const story = self.progress * CHAPTERS;
          const chapter = Math.min(CHAPTERS - 1, Math.floor(story));
          progress.current.t = reducedMotion ? SETTLED_T[chapter] : story;
          setActive((prev) => (prev === chapter ? prev : chapter));
          invalidateRef.current?.();
        },
      });
      if (!reducedMotion) {
        gsap.from("[data-process-header] > *", {
          y: 30,
          opacity: 0,
          duration: 0.8,
          ease: "power3.out",
          stagger: 0.12,
          scrollTrigger: { trigger: section, start: "top 78%" },
        });
        gsap.from("[data-process-checkpoints] > *", {
          y: 15,
          opacity: 0,
          duration: 0.5,
          ease: "power3.out",
          stagger: 0.06,
          scrollTrigger: { trigger: "[data-process-checkpoints]", start: "top 88%" },
        });
      }
    }, section);
    return () => ctx.revert();
  }, [reducedMotion]);

  return (
    <section ref={sectionRef} id="uretim-sureci" className="film-grain bg-graphite pt-28 pb-24 text-ivory md:pt-40 md:pb-32">
      <div data-process-header className="mx-auto max-w-[1200px] px-6">
        <p className="text-[11px] font-semibold tracking-[0.25em] text-ivory/50 uppercase">{t("eyebrow")}</p>
        <h2 className="font-heading mt-4 max-w-[640px] text-[clamp(31px,5.5vw,52px)] leading-[1.05] font-semibold tracking-[-0.02em]">
          {t("title")}
        </h2>
      </div>

      <div className="relative mx-auto mt-12 max-w-[1200px] px-4 md:mt-16 md:px-6 lg:grid lg:grid-cols-12 lg:gap-12">
        <div
          ref={stageRef}
          className="sticky top-14 z-10 h-[42svh] overflow-hidden rounded-2xl bg-[radial-gradient(70%_60%_at_50%_55%,#2a231d_0%,#161616_72%)] ring-1 ring-ivory/10 lg:order-2 lg:col-span-7 lg:top-[12vh] lg:h-[76vh] lg:self-start"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- transparent still of the same procedural pallet */}
          <img
            src={STILL}
            alt=""
            width={1400}
            height={710}
            loading="lazy"
            decoding="async"
            className={cn(
              "absolute top-1/2 left-1/2 w-[72%] -translate-x-1/2 -translate-y-1/2 transition-opacity duration-500",
              live && stage === "live" ? "opacity-0" : "opacity-100",
            )}
          />
          {live && (
            <ProductionStage
              progress={progress}
              invalidateRef={invalidateRef}
              ambient={!reducedMotion}
              label={t("stageLabel")}
              onReady={() => setStage((s) => (s === "failed" ? s : "live"))}
              onContextLost={() => setStage("failed")}
            />
          )}
          {video && (
            <video key={video} src={video} muted loop playsInline autoPlay={!reducedMotion} aria-hidden className="absolute inset-0 h-full w-full object-cover" />
          )}

          {/* Chapter HUD; the list beside it carries the same text for assistive tech. */}
          <div aria-hidden className="pointer-events-none absolute inset-x-4 top-4 flex items-start justify-between gap-4 font-mono text-[11px] tracking-[0.14em] uppercase">
            <span className="text-ivory/80 [direction:ltr]">
              <span className="text-industrial">{String(active + 1).padStart(2, "0")}</span> / {String(CHAPTERS).padStart(2, "0")}
            </span>
            <span className="truncate text-end text-ivory/60">{steps[active]?.title}</span>
          </div>
          {active === HEAT_CHAPTER && (
            <p aria-hidden className="pointer-events-none absolute start-4 bottom-4 rounded-sm bg-black/50 px-2 py-1 font-mono text-[11px] text-industrial ring-1 ring-industrial/40 backdrop-blur-sm">
              {t("heatReadout")}
            </p>
          )}
          <div aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-ivory/10">
            <div className="h-full bg-industrial transition-[width] duration-300 ease-out" style={{ width: `${((active + 1) / CHAPTERS) * 100}%` }} />
          </div>
        </div>

        <ol ref={listRef} className="relative lg:order-1 lg:col-span-5">
          {steps.map((step, i) => (
            <li
              key={i}
              aria-current={active === i ? "step" : undefined}
              className={cn(
                "flex min-h-[72svh] flex-col justify-end pb-[10svh] transition-opacity duration-500 lg:min-h-[82vh] lg:justify-center lg:pb-0",
                active === i ? "opacity-100" : "lg:opacity-35",
              )}
            >
              <p className="font-mono text-[13px] tracking-widest text-industrial">{String(i + 1).padStart(2, "0")}</p>
              <h3 className="font-heading mt-2 text-[clamp(24px,3vw,34px)] leading-tight font-semibold tracking-[-0.01em]">{step.title}</h3>
              <p className="mt-3 max-w-[420px] text-[15px] leading-relaxed text-ivory/65 md:text-[16px]">{step.desc}</p>
              {i === HEAT_CHAPTER && <p className="mt-4 font-mono text-[12px] text-industrial">{t("heatReadout")}</p>}
            </li>
          ))}
        </ol>
      </div>

      <div className="mx-auto mt-16 max-w-[1200px] px-6">
        <div className="h-px w-full bg-ivory/10" />
        <div className="mt-8">
          <p className="text-[11px] font-medium tracking-[0.15em] text-ivory/45 uppercase">{t("checkpointsTitle")}</p>
          <ul data-process-checkpoints className="mt-5 flex flex-wrap items-center gap-x-10 gap-y-3">
            {checkpoints.map((point) => (
              <li key={point} className="flex items-center gap-2 text-[13px] text-ivory/70">
                <span aria-hidden className="h-1 w-1 rounded-full bg-industrial" />
                {point}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
