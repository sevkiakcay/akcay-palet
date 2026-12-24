"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { useInView } from "@/hooks/use-in-view";
import { capability } from "@/lib/three/capability";
import { MEDIA, PROCESS_CHAPTERS } from "@/lib/three/media-manifest";
import { ViewportVideo } from "@/components/media/ViewportVideo";
import { StudioStill } from "@/components/three/StudioStill";
import { cn } from "@/lib/utils";
import { Link } from "@/i18n/navigation";
import { CtaArrow } from "../shared/CtaArrow";
import type { StoryProgress } from "@/components/three/ProductionStage";

gsap.registerPlugin(ScrollTrigger, SplitText);

const ProductionStage = dynamic(
  () => import("@/components/three/ProductionStage"),
  { ssr: false },
);

type Step = { title: string; desc: string };

const CHAPTERS = PROCESS_CHAPTERS.length;
/** With reduced motion the stage jumps to one settled moment per chapter instead of following the scroll. */
const SETTLED_T = [0.5, 1.55, 2.6, 3.95, 4.6, 5.6, 6.95, 7.95];
const HEAT_CHAPTER = PROCESS_CHAPTERS.indexOf("treatment");
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const NEAR_VIEWPORT: IntersectionObserverInit = {
  threshold: 0,
  rootMargin: "600px 0px",
};

function subscribeReducedMotion(onChange: () => void) {
  const mq = window.matchMedia(REDUCED_MOTION);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/**
 * "Üretim Sürecimiz" as a scroll-driven story: eight chapters of text on one
 * side, a sticky stage on the other (above them on phones) that follows the
 * scroll from the log pile through timber preparation, cutting, assembly,
 * heat treatment, inspection and the warehouse to loading the container.
 * The chapters are an ordered list, readable without the stage; the stage
 * only renders while on screen and keeps animating on its own only during
 * the saw and kiln. A chapter with footage in the media manifest shows that
 * instead, and every visual carries a label saying whether it was filmed at
 * the facility or is illustrative.
 */
export function ProcessShowcase() {
  const t = useTranslations("Process");
  const tc = useTranslations("Common");
  const steps = t.raw("steps") as Step[];
  const checkpoints = t.raw("checkpoints") as string[];
  const sectionRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const progress = useRef<StoryProgress>({ t: 0 });
  const barRef = useRef<HTMLDivElement>(null);
  const invalidateRef = useRef<(() => void) | null>(null);
  const [active, setActive] = useState(0);
  const [stage, setStage] = useState<"still" | "live" | "failed">("still");
  const { ref: stageRef, inView: nearViewport } =
    useInView<HTMLDivElement>(NEAR_VIEWPORT);
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false,
  );
  const canRun3D = useSyncExternalStore(
    subscribeReducedMotion,
    () => {
      const cap = capability();
      return cap === "ok" || cap === "reduced-motion";
    },
    () => false,
  );
  const live = canRun3D && nearViewport && stage !== "failed";
  const video = MEDIA.process[PROCESS_CHAPTERS[active]];
  const badge = video
    ? video.source === "facility"
      ? t("badge.facility")
      : t("badge.concept")
    : t("badge.concept3d");

  useEffect(() => {
    const list = listRef.current;
    const section = sectionRef.current;
    if (!list || !section) return;
    const ctx = gsap.context((self) => {
      ScrollTrigger.create({
        trigger: list,
        start: "top 62%",
        end: "bottom 62%",
        // Lenis already eases the scroll; a short scrub only rounds off the steps (touch scroll is not
        // smoothed by Lenis). scrub 1 on top of Lenis smoothed twice and the camera lagged ~2 s behind.
        scrub: reducedMotion ? false : 0.35,
        onUpdate: (self) => {
          const story = self.progress * CHAPTERS;
          const chapter = Math.min(CHAPTERS - 1, Math.floor(story));
          progress.current.t = reducedMotion ? SETTLED_T[chapter] : story;
          // The bar follows the scroll continuously; with reduced motion it steps per chapter.
          if (barRef.current)
            barRef.current.style.transform = `scaleX(${reducedMotion ? (chapter + 1) / CHAPTERS : self.progress})`;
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
        // Each chapter: number fades up, the title rises line by line from behind a mask, then the copy.
        // Split lazily, once the story is near: splitting eight titles at page load cost main-thread time.
        // Use the context argument, not `ctx`: if the page opens already scrolled past the start (reload,
        // anchor link), onEnter fires synchronously while `ctx` is still being assigned.
        const setupChapters = () =>
          self.add(() =>
            gsap.utils
              .toArray<HTMLElement>("[data-chapter]")
              .forEach((chapter) => {
                const title = chapter.querySelector<HTMLElement>(
                  "[data-chapter-title]",
                );
                if (!title) return;
                SplitText.create(title, {
                  type: "lines",
                  mask: "lines",
                  autoSplit: true,
                  onSplit: (split) =>
                    gsap
                      .timeline({
                        scrollTrigger: {
                          trigger: chapter,
                          start: "top 72%",
                          toggleActions: "play none none reverse",
                        },
                      })
                      .from(chapter.querySelector("[data-chapter-num]"), {
                        autoAlpha: 0,
                        y: 8,
                        duration: 0.5,
                        ease: "power2.out",
                      })
                      .from(
                        split.lines,
                        {
                          yPercent: 105,
                          duration: 0.9,
                          ease: "expo.out",
                          stagger: 0.08,
                        },
                        0.05,
                      )
                      .from(
                        chapter.querySelectorAll("[data-chapter-copy]"),
                        {
                          autoAlpha: 0,
                          y: 12,
                          duration: 0.6,
                          ease: "power2.out",
                          stagger: 0.08,
                        },
                        0.3,
                      ),
                });
              }),
          );
        ScrollTrigger.create({
          trigger: list,
          start: "top bottom+=400",
          once: true,
          onEnter: setupChapters,
        });
        gsap.from("[data-process-checkpoints] > *", {
          y: 15,
          opacity: 0,
          duration: 0.5,
          ease: "power3.out",
          stagger: 0.06,
          scrollTrigger: {
            trigger: "[data-process-checkpoints]",
            start: "top 88%",
          },
        });
      }
    }, section);
    return () => ctx.revert();
  }, [reducedMotion]);

  return (
    <section
      ref={sectionRef}
      id="uretim-sureci"
      className="film-grain bg-graphite pt-28 pb-24 text-ivory md:pt-40 md:pb-32"
    >
      <div data-process-header className="mx-auto max-w-[1200px] px-6">
        <p className="text-[11px] font-semibold tracking-[0.25em] text-ivory/50 uppercase">
          {t("eyebrow")}
        </p>
        <h2 className="font-heading mt-4 max-w-[640px] text-[clamp(31px,5.5vw,52px)] leading-[1.05] font-semibold tracking-[-0.02em]">
          {t("title")}
        </h2>
      </div>

      <div className="relative mx-auto mt-12 max-w-[1200px] px-4 md:mt-16 md:px-6 lg:grid lg:grid-cols-12 lg:gap-12">
        <div
          ref={stageRef}
          className="sticky top-14 z-10 h-[42svh] overflow-hidden rounded-2xl bg-[radial-gradient(70%_60%_at_50%_55%,#2a231d_0%,#161616_72%)] ring-1 ring-ivory/10 lg:order-2 lg:col-span-7 lg:top-[12vh] lg:h-[76vh] lg:self-start"
        >
          <StudioStill
            sizes="(min-width: 1024px) 48vw, 86vw"
            loading="lazy"
            decoding="async"
            className={cn(
              "absolute top-1/2 left-1/2 w-[86%] -translate-x-1/2 -translate-y-1/2 transition-opacity duration-500",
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
            <ViewportVideo
              key={video.mp4}
              asset={video}
              still={reducedMotion}
              className="absolute inset-0"
            />
          )}

          {/* Chapter HUD; the list beside it carries the same text for assistive tech. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-4 top-4 flex items-start justify-between gap-4 font-mono text-[11px] tracking-[0.14em] uppercase"
          >
            <span className="text-ivory/80 [direction:ltr]">
              <span className="text-industrial">
                {String(active + 1).padStart(2, "0")}
              </span>{" "}
              / {String(CHAPTERS).padStart(2, "0")}
            </span>
            <span className="truncate text-end text-ivory/60">
              {steps[active]?.title}
            </span>
          </div>
          {/* Says what the visitor is looking at: our facility, or an illustration of the process. */}
          <p className="pointer-events-none absolute end-4 bottom-4 rounded-sm bg-black/50 px-2 py-1 text-[10.5px] tracking-[0.06em] text-ivory/70 ring-1 ring-ivory/15 backdrop-blur-sm">
            {badge}
          </p>
          {active === HEAT_CHAPTER && (
            <p
              aria-hidden
              className="pointer-events-none absolute start-4 bottom-4 rounded-sm bg-black/50 px-2 py-1 font-mono text-[11px] text-industrial ring-1 ring-industrial/40 backdrop-blur-sm"
            >
              {t("heatReadout")}
            </p>
          )}
          <div
            aria-hidden
            className="absolute inset-x-0 bottom-0 h-0.5 bg-ivory/10"
          >
            <div
              ref={barRef}
              className="h-full origin-left scale-x-0 bg-industrial rtl:origin-right"
            />
          </div>
        </div>

        <ol ref={listRef} className="relative lg:order-1 lg:col-span-5">
          {steps.map((step, i) => (
            <li
              key={i}
              data-chapter
              aria-current={active === i ? "step" : undefined}
              className={cn(
                "flex min-h-[62svh] flex-col justify-end pb-[8svh] transition-opacity duration-500 lg:min-h-[72vh] lg:justify-center lg:pb-0",
                active === i ? "opacity-100" : "lg:opacity-35",
              )}
            >
              <p
                data-chapter-num
                className="font-mono text-[13px] tracking-widest text-industrial"
              >
                {String(i + 1).padStart(2, "0")}
              </p>
              <h3
                data-chapter-title
                className="font-heading mt-2 text-[clamp(24px,3vw,34px)] leading-tight font-semibold tracking-[-0.01em]"
              >
                {step.title}
              </h3>
              <p
                data-chapter-copy
                className="mt-3 max-w-[420px] text-[15px] leading-relaxed text-ivory/65 md:text-[16px]"
              >
                {step.desc}
              </p>
              {i === HEAT_CHAPTER && (
                <p
                  data-chapter-copy
                  className="mt-4 font-mono text-[12px] text-industrial"
                >
                  {t("heatReadout")}
                </p>
              )}
            </li>
          ))}
        </ol>
      </div>

      <div className="mx-auto mt-16 max-w-[1200px] px-6">
        <div className="h-px w-full bg-ivory/10" />
        <div className="mt-8">
          <p className="text-[11px] font-medium tracking-[0.15em] text-ivory/45 uppercase">
            {t("checkpointsTitle")}
          </p>
          <ul
            data-process-checkpoints
            className="mt-5 flex flex-wrap items-center gap-x-10 gap-y-3"
          >
            {checkpoints.map((point) => (
              <li
                key={point}
                className="flex items-center gap-2 text-[13px] text-ivory/70"
              >
                <span
                  aria-hidden
                  className="h-1 w-1 rounded-full bg-industrial"
                />
                {point}
              </li>
            ))}
          </ul>
        </div>

        {/* The story ends on what to do next. */}
        <div className="mt-14 flex flex-col gap-6 border-t border-ivory/10 pt-10 md:flex-row md:items-center md:justify-between">
          <p className="font-heading max-w-[460px] text-[clamp(22px,2.6vw,30px)] leading-tight font-semibold tracking-[-0.01em]">
            {t("ctaTitle")}
          </p>
          <div className="flex flex-wrap gap-3 text-[15px] font-medium">
            <Link
              href="/pallet-workshop"
              className="group inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-primary-foreground transition duration-300 hover:bg-primary/90 active:scale-[0.97]"
            >
              {tc("customSolutions")}
              <CtaArrow />
            </Link>
            <a
              href="#iletisim"
              className="inline-flex rounded-full border border-ivory/25 px-6 py-3 text-ivory transition duration-300 hover:border-ivory/50 active:scale-[0.97]"
            >
              {tc("contactSales")}
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
