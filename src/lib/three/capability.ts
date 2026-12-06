/**
 * Decides whether a decorative 3D scene may start on this device. Everything
 * the scenes show is also in the page as HTML, so saying "no" only swaps the
 * canvas for a still image.
 */

export type GlSupport = "ok" | "software" | "none";
export type Capability = "ok" | "reduced-motion" | "save-data" | "no-webgl" | "software-webgl";

let cached: GlSupport | null = null;

/** Whether a canvas can get a WebGL context, and whether the browser warns it'd be slow (software rendering). */
export function glSupport(): GlSupport {
  if (cached) return cached;
  const probe = (opts: WebGLContextAttributes) => {
    try {
      const c = document.createElement("canvas");
      const gl = (c.getContext("webgl2", opts) ?? c.getContext("webgl", opts)) as WebGLRenderingContext | null;
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
      return !!gl;
    } catch {
      return false;
    }
  };
  if (probe({ failIfMajorPerformanceCaveat: true })) cached = "ok";
  else cached = probe({}) ? "software" : "none";
  return cached;
}

/** Software WebGL is allowed only when a build opts in (used for headless visual tests). */
const ALLOW_SOFTWARE = process.env.NEXT_PUBLIC_ALLOW_SOFTWARE_WEBGL === "1";

export function capability(): Capability {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return "reduced-motion";
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return "save-data";
  const gl = glSupport();
  if (gl === "none") return "no-webgl";
  if (gl === "software" && !ALLOW_SOFTWARE) return "software-webgl";
  return "ok";
}
