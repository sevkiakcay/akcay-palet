"use client";

import dynamic from "next/dynamic";
import { useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Link } from "@/i18n/navigation";
import { useInView } from "@/hooks/use-in-view";
import { calc, WOOD_KEYS, type PalletType, type PartKind } from "@/lib/pallet/model";
import {
  matchPreset,
  presetConfig,
  quickDesign,
  workshopQuery,
  QUICK_DEFAULT,
  QUICK_LIMITS,
  QUICK_PRESETS,
  type QuickConfig,
  type QuickPresetId,
} from "@/lib/pallet/configurator";
import { capability } from "@/lib/three/capability";
import { cn } from "@/lib/utils";
import { StudioStill } from "@/components/three/StudioStill";
import type { ConfiguratorControl } from "@/components/three/ConfiguratorStage";
import { CtaArrow } from "../shared/CtaArrow";

gsap.registerPlugin(ScrollTrigger);

const ConfiguratorStage = dynamic(() => import("@/components/three/ConfiguratorStage"), { ssr: false });

const NEAR_VIEWPORT: IntersectionObserverInit = { threshold: 0, rootMargin: "400px 0px" };
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const PART_ORDER: PartKind[] = ["top", "cross", "stringer", "block", "bottom"];
const TYPES: PalletType[] = ["blok", "kizak"];

function subscribeReducedMotion(onChange: () => void) {
  const mq = window.matchMedia(REDUCED_MOTION);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function presetLabel(id: QuickPresetId) {
  return id.startsWith("cp") ? id.toUpperCase() : id.replace("x", " × ");
}

const chip =
  "inline-flex rounded-full border border-ivory/12 px-3.5 py-1.5 text-[13px] text-ivory/80 transition duration-300 [direction:ltr] hover:border-industrial hover:text-ivory active:scale-[0.96] aria-pressed:border-industrial aria-pressed:bg-industrial/15 aria-pressed:text-ivory";
/** Stage controls come in two skins: light in the studio, dark in the technical view (`data-tech` on the card). */
const toolBtn =
  "flex size-8 items-center justify-center rounded-lg text-[#202320] transition hover:bg-black/8 active:scale-95 aria-pressed:bg-[#202320] aria-pressed:text-white group-data-[tech=true]/stage:text-ivory group-data-[tech=true]/stage:hover:bg-white/10 group-data-[tech=true]/stage:aria-pressed:bg-ivory group-data-[tech=true]/stage:aria-pressed:text-[#202320]";
const modeBtn =
  "rounded-md px-2.5 py-1.5 text-[11.5px] font-semibold text-[#5a5b55] transition sm:px-3.5 sm:text-[12px] aria-pressed:bg-white aria-pressed:text-[#202320] group-data-[tech=true]/stage:text-ivory/70 group-data-[tech=true]/stage:aria-pressed:bg-white/12 group-data-[tech=true]/stage:aria-pressed:text-[#ff8a5c]";

const ICONS = {
  layers: "M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
  dims: "M3 7h18v10H3zM7 7v5M11 7v3M15 7v5M19 7v3",
  rotate: "M5 7a10 5 0 1 0 14 0M2 5l3 2-1 4M12 4v16",
  minus: "M5 12h14",
  plus: "M5 12h14M12 5v14",
  reset: "M4 5v5h5M4.5 10a8 8 0 1 1-.5 4",
};

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={ICONS[name]} />
    </svg>
  );
}

function Slider({
  id,
  label,
  value,
  display,
  min,
  max,
  step,
  onChange,
  hint,
}: {
  id: string;
  label: string;
  value: number;
  display: ReactNode;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  hint?: string;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={id} className="text-[13px] font-medium text-ivory/80">
          {label}
        </label>
        <output htmlFor={id} className="font-mono text-[13px] text-ivory tabular-nums [direction:ltr] [unicode-bidi:isolate]">
          {display}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-describedby={hint ? `${id}_hint` : undefined}
        className="mt-2 h-1.5 w-full cursor-pointer accent-industrial"
      />
      {hint && (
        <p id={`${id}_hint`} className="mt-1.5 text-[12px] leading-snug text-ivory/45">
          {hint}
        </p>
      )}
    </div>
  );
}

/**
 * "Paletini Hazırla": quick configurator with a live 3D stage — standard and CP
 * footprints, block or stringer construction, wood species, sliders for size,
 * deck boards and the load to carry. The stage is a daylight studio with
 * orbit/zoom, turntable, an assembly slider, a technical view, dimension
 * callouts and a component legend that marks each part kind in 3D. Everything it shows is also listed as
 * text beside it. "Request a quote" carries the configuration into the
 * Workshop, which opens its quote form with it.
 */
export function PalletBuilderTeaser() {
  const t = useTranslations("Builder");
  const tw = useTranslations("Workshop");
  const locale = useLocale();
  const nf = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const [config, setConfig] = useState<QuickConfig>(QUICK_DEFAULT);
  const [explode, setExplode] = useState(0);
  const [scrubbing, setScrubbing] = useState(false);
  const [technical, setTechnical] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [showDims, setShowDims] = useState(true);
  const [engaged, setEngaged] = useState(false);
  const [picked, setPicked] = useState<PartKind | null>(null);
  const [stage, setStage] = useState<"still" | "live" | "failed">("still");
  const controlRef = useRef<ConfiguratorControl | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const { ref: stageRef, inView: nearViewport } = useInView<HTMLDivElement>(NEAR_VIEWPORT);
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, () => window.matchMedia(REDUCED_MOTION).matches, () => false);

  const design = useMemo(() => quickDesign(config), [config]);
  // The 3D rebuild trails the slider by a frame or two so dragging stays responsive.
  const stageDesign = useDeferredValue(design);
  const c = useMemo(() => calc(design), [design]);
  const preset = matchPreset(config);

  // The orbit view is interactive, so it's offered even with reduced motion (it never moves on its own).
  const canRun3D = useSyncExternalStore(
    subscribeReducedMotion,
    () => {
      const cap = capability();
      return cap === "ok" || cap === "reduced-motion";
    },
    () => false,
  );
  const live = canRun3D && nearViewport && stage !== "failed";

  const counts = useMemo(() => {
    const byKind = new Map<PartKind, number>();
    for (const r of c.bom) byKind.set(r.k, (byKind.get(r.k) ?? 0) + r.n);
    return PART_ORDER.filter((k) => byKind.has(k)).map((k) => [k, byKind.get(k) ?? 0] as const);
  }, [c.bom]);
  // A kind the current construction doesn't have (e.g. blocks on a stringer pallet) highlights nothing.
  const highlight = picked && counts.some(([k]) => k === picked) ? picked : null;

  useEffect(() => {
    if (window.matchMedia(REDUCED_MOTION).matches) return;
    const section = sectionRef.current;
    if (!section) return;
    const ctx = gsap.context(() => {
      gsap.from("[data-builder-text] > *", {
        y: 30,
        opacity: 0,
        duration: 0.8,
        ease: "power3.out",
        stagger: 0.08,
        scrollTrigger: { trigger: section, start: "top 75%" },
      });
    }, section);
    return () => ctx.revert();
  }, []);

  const set = (patch: Partial<QuickConfig>) => setConfig((prev) => ({ ...prev, ...patch }));
  const mm = (n: number) => `${nf.format(Math.round(n))} mm`;
  const dimLabels = {
    L: mm(design.L),
    W: mm(design.W),
    H: mm(c.H),
    board: t("board", { t: nf.format(design.topT) }),
  };

  return (
    <section
      ref={sectionRef}
      id="paletini-hazirla"
      className="film-grain bg-graphite px-4 py-24 text-ivory md:px-6 md:py-36"
    >
      <div className="mx-auto grid max-w-[1200px] gap-10 lg:grid-cols-12 lg:gap-12">
        {/* Stage first on small screens, right-hand column (7/12) on large ones. */}
        <div className="lg:order-2 lg:col-span-7">
          <div className="lg:sticky lg:top-24">
            <div data-tech={technical} className="group/stage overflow-hidden rounded-2xl bg-[#eeede8] ring-1 ring-ivory/10 data-[tech=true]:bg-[#171b1d]">
            <div
              ref={stageRef}
              onPointerDown={() => setEngaged(true)}
              onPointerLeave={() => setEngaged(false)}
              className={cn(
                "relative aspect-[4/3] overflow-hidden",
                technical
                  ? "bg-[radial-gradient(#ffffff14_1px,transparent_1px),radial-gradient(75%_70%_at_50%_50%,#262d30_0%,#171b1d_100%)] bg-[length:22px_22px,100%_100%]"
                  : "bg-[radial-gradient(75%_70%_at_50%_45%,#fcfcfa_0%,#eeede8_100%)]",
              )}
            >
              <StudioStill
                sizes="(min-width: 1024px) 56vw, 100vw"
                alt={t("imageAlt")}
                loading="lazy"
                decoding="async"
                className={cn(
                  "absolute top-1/2 left-1/2 w-full -translate-x-1/2 -translate-y-1/2 transition-opacity duration-500",
                  stage === "live" && live ? "opacity-0" : "opacity-100",
                )}
              />
              {live && (
                <ConfiguratorStage
                  design={stageDesign}
                  explode={explode}
                  scrubbing={scrubbing}
                  autoRotate={autoRotate}
                  onGrab={() => setAutoRotate(false)}
                  technical={technical}
                  showDims={showDims}
                  zoomEnabled={engaged}
                  reducedMotion={reducedMotion}
                  labels={dimLabels}
                  highlight={highlight}
                  label={t("stageLabel", { L: design.L, W: design.W })}
                  controlRef={controlRef}
                  onContextLost={() => setStage("failed")}
                  onReady={() => setStage((s) => (s === "failed" ? s : "live"))}
                />
              )}

              {live && (
                <>
                  <div role="group" aria-label={tw("viewLabel")} className="absolute start-3 top-3 flex rounded-lg bg-[#dad9d3] p-0.5 group-data-[tech=true]/stage:bg-white/8">
                    <button type="button" aria-pressed={!technical} onClick={() => setTechnical(false)} className={modeBtn}>
                      {t("studio")}
                    </button>
                    <button type="button" aria-pressed={technical} onClick={() => setTechnical(true)} className={modeBtn}>
                      {tw("viewDrawing")}
                    </button>
                  </div>
                  <div
                    role="toolbar"
                    aria-label={t("controls")}
                    className="absolute end-2 bottom-2 flex gap-0.5 rounded-xl border border-black/10 bg-white/85 p-1 group-data-[tech=true]/stage:border-white/10 group-data-[tech=true]/stage:bg-[#171b1d]/85 sm:end-3 sm:top-3 sm:bottom-auto"
                  >
                    <button type="button" title={t("dims")} aria-label={t("dims")} aria-pressed={showDims} onClick={() => setShowDims((v) => !v)} className={toolBtn}>
                      <Icon name="dims" />
                    </button>
                    <button type="button" title={t("rotate")} aria-label={t("rotate")} aria-pressed={autoRotate} onClick={() => setAutoRotate((v) => !v)} className={toolBtn}>
                      <Icon name="rotate" />
                    </button>
                    <button type="button" title={t("zoomOut")} aria-label={t("zoomOut")} onClick={() => controlRef.current?.zoom(-1)} className={toolBtn}>
                      <Icon name="minus" />
                    </button>
                    <button type="button" title={t("zoomIn")} aria-label={t("zoomIn")} onClick={() => controlRef.current?.zoom(1)} className={toolBtn}>
                      <Icon name="plus" />
                    </button>
                    <button
                      type="button"
                      title={t("resetView")}
                      aria-label={t("resetView")}
                      onClick={() => {
                        setAutoRotate(false);
                        setScrubbing(false);
                        setExplode(0);
                        controlRef.current?.reset();
                      }}
                      className={toolBtn}
                    >
                      <Icon name="reset" />
                    </button>
                  </div>
                </>
              )}
            </div>
            {live && (
              <div className="flex items-center gap-4 border-t border-black/10 px-3 py-3 group-data-[tech=true]/stage:border-white/10 sm:px-4">
                <button
                  type="button"
                  onClick={() => {
                    setScrubbing(false);
                    setExplode(explode > 0 ? 0 : 1);
                  }}
                  className="flex shrink-0 items-center gap-2 rounded-lg bg-primary px-3.5 py-2.5 text-[12.5px] font-semibold text-primary-foreground transition hover:bg-primary/90 active:scale-[0.97]"
                >
                  <Icon name="layers" />
                  {explode > 0 ? t("join") : t("explode")}
                </button>
                <label htmlFor="qc_explode" className="hidden font-mono text-[11px] tracking-[0.1em] text-[#5a5b55] uppercase group-data-[tech=true]/stage:text-ivory/70 sm:block">
                  {t("assembly")}
                </label>
                <input
                  id="qc_explode"
                  type="range"
                  min={0}
                  max={100}
                  aria-label={t("assembly")}
                  value={Math.round(explode * 100)}
                  onChange={(e) => {
                    setScrubbing(true);
                    setExplode(Number(e.target.value) / 100);
                  }}
                  className="h-1.5 w-full min-w-0 cursor-pointer accent-industrial"
                />
                <output htmlFor="qc_explode" className="w-10 shrink-0 text-end font-mono text-[11.5px] text-[#5a5b55] tabular-nums [direction:ltr] group-data-[tech=true]/stage:text-ivory/70">
                  %{Math.round(explode * 100)}
                </output>
              </div>
            )}
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 rounded-xl border border-ivory/10 px-5 py-4 text-[13px] sm:grid-cols-4">
              <div className="col-span-2">
                <dt className="text-[11px] tracking-[0.12em] text-ivory/45 uppercase">{t("summary")}</dt>
                <dd className="mt-1 font-mono text-[15px] text-ivory [direction:ltr] rtl:text-end">
                  {nf.format(design.L)} × {nf.format(design.W)} × {nf.format(Math.round(c.H))} mm
                </dd>
              </div>
              <div>
                <dt className="text-[11px] tracking-[0.06em] text-ivory/45">{tw("fields.wood")}</dt>
                <dd className="mt-1 text-ivory">{tw(`options.wood.${design.wood}`)}</dd>
              </div>
              <div>
                <dt className="text-[11px] tracking-[0.06em] text-ivory/45">{t("load")}</dt>
                <dd className="mt-1 font-mono text-ivory tabular-nums">
                  {config.load > 0 ? `${nf.format(config.load)} kg` : t("loadUnset")}
                </dd>
              </div>
            </dl>

            {/* Component legend: the bill of materials by part kind; picking one marks it in the 3D view. */}
            <div role="group" aria-labelledby="qc_parts" className="mt-4">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <p id="qc_parts" className="text-[11px] font-medium tracking-[0.15em] text-ivory/45 uppercase">
                  {t("components")}
                </p>
                {live && <p className="text-[12px] text-ivory/40">{t("componentsHint")}</p>}
              </div>
              <ul className="mt-2.5 flex flex-wrap gap-2">
                {counts.map(([k, n]) => (
                  <li key={k}>
                    <button
                      type="button"
                      aria-pressed={highlight === k}
                      onClick={() => setPicked((cur) => (cur === k ? null : k))}
                      className={cn(chip, "gap-2 [direction:inherit]")}
                    >
                      {tw(`parts.${k}`)}
                      <span className="font-mono text-ivory/55 tabular-nums">{nf.format(n)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div data-builder-text className="lg:order-1 lg:col-span-5">
          <p className="text-[11px] font-semibold tracking-[0.25em] text-ivory/50 uppercase">{tw("eyebrow")}</p>
          <h2 className="font-heading mt-4 text-[clamp(33px,5vw,52px)] leading-[1.03] font-semibold tracking-[-0.02em]">
            {t("title")}
          </h2>
          <p className="mt-5 max-w-[460px] text-[15px] leading-relaxed text-ivory/60 md:text-[16px]">{t("body")}</p>

          <fieldset className="mt-9">
            <legend className="text-[11px] font-medium tracking-[0.15em] text-ivory/45 uppercase">{t("groupStandard")}</legend>
            <div className="mt-3 flex flex-wrap gap-2">
              {QUICK_PRESETS.filter((p) => p.group === "standard").map((p) => (
                <button key={p.id} type="button" aria-pressed={preset === p.id} onClick={() => setConfig(presetConfig(p.id, config))} className={chip}>
                  {presetLabel(p.id)}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="mt-6">
            <legend className="text-[11px] font-medium tracking-[0.15em] text-ivory/45 uppercase">{t("groupCp")}</legend>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {QUICK_PRESETS.filter((p) => p.group === "cp").map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={preset === p.id}
                  onClick={() => setConfig(presetConfig(p.id, config))}
                  title={`${p.L} × ${p.W} mm`}
                  className={cn(chip, "px-3")}
                >
                  {presetLabel(p.id)}
                </button>
              ))}
            </div>
            <p className="mt-2.5 max-w-[440px] text-[12px] leading-snug text-ivory/45">{t("cpNote")}</p>
          </fieldset>
          <fieldset className="mt-6">
            <legend className="text-[11px] font-medium tracking-[0.15em] text-ivory/45 uppercase">{t("construction")}</legend>
            <div className="mt-3 flex flex-wrap gap-2">
              {TYPES.map((type) => (
                <button key={type} type="button" aria-pressed={config.type === type} onClick={() => set({ type })} className={cn(chip, "[direction:inherit]")}>
                  {tw(`options.type.${type}`)}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="mt-6">
            <legend className="text-[11px] font-medium tracking-[0.15em] text-ivory/45 uppercase">{t("wood")}</legend>
            <div className="mt-3 flex flex-wrap gap-2">
              {WOOD_KEYS.map((wood) => (
                <button key={wood} type="button" aria-pressed={config.wood === wood} onClick={() => set({ wood })} className={cn(chip, "[direction:inherit]")}>
                  {tw(`options.wood.${wood}`)}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="mt-8 space-y-6">
            <Slider id="qc_L" label={t("length")} value={config.L} display={mm(config.L)} {...QUICK_LIMITS.L} onChange={(L) => set({ L })} />
            <Slider id="qc_W" label={t("width")} value={config.W} display={mm(config.W)} {...QUICK_LIMITS.W} onChange={(W) => set({ W })} />
            <Slider id="qc_N" label={t("boards")} value={config.topN} display={nf.format(config.topN)} {...QUICK_LIMITS.topN} onChange={(topN) => set({ topN })} />
            <Slider
              id="qc_load"
              label={t("load")}
              value={config.load}
              display={config.load > 0 ? `${nf.format(config.load)} kg` : t("loadUnset")}
              {...QUICK_LIMITS.load}
              onChange={(load) => set({ load })}
              hint={t("loadHint")}
            />
          </div>

          <div className="mt-10 flex flex-wrap items-center gap-3">
            <Link
              href={{ pathname: "/pallet-workshop", query: workshopQuery(config, true) }}
              className="group inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-[15px] font-semibold text-primary-foreground transition duration-300 hover:bg-primary/90 active:scale-[0.97]"
            >
              {t("quoteThis")}
              <CtaArrow />
            </Link>
            <Link
              href={{ pathname: "/pallet-workshop", query: workshopQuery(config, false) }}
              className="inline-flex rounded-full border border-ivory/20 px-6 py-3 text-[15px] text-ivory transition duration-300 hover:border-ivory/50 active:scale-[0.97]"
            >
              {t("refine")}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
