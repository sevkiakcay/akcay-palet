import {
  BufferAttribute,
  BufferGeometry,
  LinearFilter,
  Mesh,
  NoColorSpace,
  OrthographicCamera,
  PlaneGeometry,
  Points,
  Scene,
  ShaderMaterial,
  Texture,
  Vector2,
  WebGLRenderer,
} from "three";

export type ScrubberOptions = {
  dir: string;
  count: number;
  /** Opening framing: zoomed in by `scale` around `origin` (0–1 from the top left), easing out to the full frame. */
  opening: { scale: number; origin: [number, number] };
  /** How fast the picture catches up with the scroll (1/s). Higher follows the finger more tightly. */
  response: number;
  /** Floating sawdust specks. */
  dust: number;
  onReady: () => void;
  onLost: () => void;
};

const FRAME_ASPECT = 16 / 9;
/** Decoded frames kept around the playhead. A 1080p frame is 8 MB, so the whole film can't stay decoded. */
const WINDOW = 5;
/** Share of the step between two frames that is spent cross-fading. */
const BLEND = 0.2;
const PARALLEL = 4;

const filmVertex = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = vec2(uv.x, 1.0 - uv.y); gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const filmFragment = /* glsl */ `
  uniform sampler2D uA, uB;
  uniform float uMix, uScale, uAspect;
  uniform vec2 uOrigin;
  varying vec2 vUv;
  void main() {
    // Undo the zoom, then fit like CSS object-fit: cover; both match the poster underneath.
    vec2 p = uOrigin + (vUv - uOrigin) / uScale - 0.5;
    p *= uAspect > ${FRAME_ASPECT.toFixed(5)} ? vec2(1.0, ${FRAME_ASPECT.toFixed(5)} / uAspect) : vec2(uAspect / ${FRAME_ASPECT.toFixed(5)}, 1.0);
    p += 0.5;
    gl_FragColor = vec4(mix(texture2D(uA, p).rgb, texture2D(uB, p).rgb, uMix), 1.0);
  }
`;
const dustVertex = /* glsl */ `
  attribute vec3 seed;
  uniform float uProgress, uAspect, uPixel;
  varying float vAlpha;
  void main() {
    // Nearer specks (seed.z → 1) travel further with the scroll: cheap parallax in front of the film.
    float depth = mix(0.35, 1.0, seed.z);
    float y = fract(seed.y + uProgress * depth * 0.9);
    float x = fract(seed.x + uProgress * depth * 0.22 + sin(uProgress * 5.0 + seed.y * 20.0) * 0.012);
    gl_Position = vec4(x * 2.0 - 1.0, y * 2.0 - 1.0, 0.0, 1.0);
    gl_PointSize = mix(1.5, 5.0, seed.z * seed.z) * uPixel;
    vAlpha = smoothstep(0.0, 0.12, uProgress) * smoothstep(0.0, 0.2, y) * smoothstep(1.0, 0.8, y) * mix(0.35, 0.16, seed.z);
  }
`;
const dustFragment = /* glsl */ `
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    gl_FragColor = vec4(0.96, 0.84, 0.66, vAlpha * smoothstep(1.0, 0.1, d));
  }
`;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Coarse to fine: the ends and a few steps first, so the film can already be scrubbed while the rest loads. */
function loadOrder(count: number) {
  const order = new Set([0, count - 1]);
  for (let step = 16; step >= 1; step /= 2) for (let i = 0; i < count; i += step) order.add(i);
  return [...order];
}

/**
 * Draws a numbered frame sequence on a full-canvas quad and scrubs it to a
 * 0–1 progress. Renders only while something changes. Neighbouring frames are
 * blended while moving; at rest it settles on a whole frame, so a still
 * picture is always sharp.
 */
export class FilmScrubber {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new OrthographicCamera();
  private film: ShaderMaterial;
  private dust: ShaderMaterial;
  private geometries: BufferGeometry[] = [];
  private slots = [0, 1].map(() => ({ index: -1, texture: new Texture() }));
  private blobs: (Blob | undefined)[] = [];
  private decoded = new Map<number, ImageBitmap>();
  private decoding = new Set<number>();
  private abort = new AbortController();
  private target = 0;
  private current = 0;
  private raf = 0;
  private last = 0;
  private settle: ReturnType<typeof setTimeout> | undefined;
  private ready = false;
  private disposed = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private options: ScrubberOptions,
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, alpha: true, depth: false, stencil: false, powerPreference: "high-performance" });
    for (const { texture } of this.slots) {
      texture.colorSpace = NoColorSpace;
      texture.generateMipmaps = false;
      texture.minFilter = texture.magFilter = LinearFilter;
      texture.flipY = false;
    }
    this.film = new ShaderMaterial({
      vertexShader: filmVertex,
      fragmentShader: filmFragment,
      depthTest: false,
      uniforms: {
        uA: { value: this.slots[0].texture },
        uB: { value: this.slots[1].texture },
        uMix: { value: 0 },
        uScale: { value: options.opening.scale },
        uAspect: { value: FRAME_ASPECT },
        uOrigin: { value: new Vector2(...options.opening.origin) },
      },
    });
    this.dust = new ShaderMaterial({
      vertexShader: dustVertex,
      fragmentShader: dustFragment,
      transparent: true,
      depthTest: false,
      uniforms: { uProgress: { value: 0 }, uAspect: this.film.uniforms.uAspect, uPixel: { value: 1 } },
    });
    const quad = new PlaneGeometry(2, 2);
    const specks = new BufferGeometry();
    const seeds = Float32Array.from({ length: options.dust * 3 }, (_, i) => (Math.sin(i * 127.1 + 311.7) * 43758.5453) % 1).map(Math.abs);
    specks.setAttribute("position", new BufferAttribute(seeds, 3));
    specks.setAttribute("seed", new BufferAttribute(seeds, 3));
    this.geometries.push(quad, specks);
    const plane = new Mesh(quad, this.film);
    const points = new Points(specks, this.dust);
    plane.frustumCulled = points.frustumCulled = false;
    points.renderOrder = 1;
    this.scene.add(plane, points);
    canvas.addEventListener("webglcontextlost", this.lost);
    void this.load();
  }

  resize(width: number, height: number) {
    if (!width || !height || this.disposed) return;
    // No point in more pixels than the 1920-wide source has.
    const ratio = Math.min(window.devicePixelRatio, 3, Math.max(1, 1920 / width));
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.film.uniforms.uAspect.value = width / height;
    this.dust.uniforms.uPixel.value = ratio;
    this.request();
  }

  setProgress(progress: number) {
    const exact = Math.min(1, Math.max(0, progress)) * (this.options.count - 1);
    this.target = exact;
    clearTimeout(this.settle);
    this.settle = setTimeout(() => {
      this.target = Math.round(exact);
      this.request();
    }, 140);
    this.request();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.abort.abort();
    clearTimeout(this.settle);
    cancelAnimationFrame(this.raf);
    this.canvas.removeEventListener("webglcontextlost", this.lost);
    for (const { texture } of this.slots) texture.dispose();
    for (const bitmap of this.decoded.values()) bitmap.close();
    this.decoded.clear();
    for (const geometry of this.geometries) geometry.dispose();
    this.film.dispose();
    this.dust.dispose();
    this.renderer.dispose();
  }

  private lost = () => {
    this.dispose();
    this.options.onLost();
  };

  private async load() {
    const queue = loadOrder(this.options.count);
    const worker = async () => {
      for (let i = queue.shift(); i !== undefined; i = queue.shift()) {
        try {
          const response = await fetch(`${this.options.dir}/${String(i).padStart(3, "0")}.webp`, { signal: this.abort.signal, priority: "low" });
          if (!response.ok) continue;
          this.blobs[i] = await response.blob();
          this.request();
        } catch {
          // A missing frame is bridged by its neighbours.
          if (this.disposed) return;
        }
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));
  }

  /** The loaded frame at or next to `i`, searching away from the other neighbour. */
  private nearest(i: number, dir: 1 | -1) {
    const { count } = this.options;
    for (let k = i; k >= 0 && k < count; k += dir) if (this.blobs[k]) return k;
    for (let k = i; k >= 0 && k < count; k -= dir) if (this.blobs[k]) return k;
    return -1;
  }

  private decode(i: number) {
    const blob = this.blobs[i];
    if (!blob || this.decoded.has(i) || this.decoding.has(i)) return;
    this.decoding.add(i);
    createImageBitmap(blob)
      .then((bitmap) => {
        if (this.disposed) return bitmap.close();
        this.decoded.set(i, bitmap);
        this.request();
      })
      .catch(() => {
        this.blobs[i] = undefined;
      })
      .finally(() => this.decoding.delete(i));
  }

  private request() {
    if (!this.raf && !this.disposed) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    }
  }

  private tick = (now: number) => {
    this.raf = 0;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    const gap = this.target - this.current;
    this.current = Math.abs(gap) < 0.004 ? this.target : this.current + gap * (1 - Math.exp(-dt * this.options.response));

    const lo = this.nearest(Math.floor(this.current), -1);
    const hi = this.nearest(Math.ceil(this.current), 1);
    if (lo >= 0) {
      this.decode(lo);
      this.decode(hi);
      const centre = Math.round(this.current);
      const ahead = gap < 0 ? -1 : 1;
      for (let k = 1; k <= WINDOW; k++) this.decode(centre + k * ahead);
      for (let k = 1; k <= 2; k++) this.decode(centre - k * ahead);
      this.draw(lo, hi);
      for (const [i, bitmap] of this.decoded) {
        if (Math.abs(i - centre) > WINDOW + 2 && i !== lo && i !== hi && !this.slots.some((s) => s.index === i)) {
          bitmap.close();
          this.decoded.delete(i);
        }
      }
    }
    if (this.current !== this.target) {
      this.raf = requestAnimationFrame(this.tick);
    }
  };

  private draw(lo: number, hi: number) {
    // Until a frame is decoded, hold the closest one that is, rather than flash.
    const pick = (i: number) => {
      if (this.decoded.has(i)) return i;
      let best = -1;
      for (const k of this.decoded.keys()) if (best < 0 || Math.abs(k - i) < Math.abs(best - i)) best = k;
      return best;
    };
    const a = pick(lo);
    const b = pick(hi);
    if (a < 0 || b < 0) return;
    // Each frame keeps its texture while it is in use, so moving on one frame uploads one image, not two.
    const slotA = this.slots.findIndex((s) => s.index === a);
    const slotB = this.slots.findIndex((s) => s.index === b);
    const useA = slotA >= 0 ? slotA : slotB >= 0 ? 1 - slotB : 0;
    this.upload(useA, a);
    const useB = a === b ? useA : 1 - useA;
    if (a !== b) this.upload(useB, b);
    else if (this.slots[1 - useA].index < 0) this.upload(1 - useA, a);

    const progress = this.current / (this.options.count - 1);
    const { scale } = this.options.opening;
    const u = this.film.uniforms;
    u.uA.value = this.slots[useA].texture;
    u.uB.value = this.slots[useB].texture;
    // A long cross-fade shows two nail guns when the hand moves fast, so only a short one softens the step.
    const between = a === b ? 0 : (this.current - a) / (b - a);
    u.uMix.value = Math.min(1, Math.max(0, (between - 0.5) / BLEND + 0.5));
    u.uScale.value = scale + (1 - scale) * smooth(0.05, 0.6, progress);
    this.dust.uniforms.uProgress.value = progress;
    this.renderer.render(this.scene, this.camera);
    if (!this.ready) {
      this.ready = true;
      this.options.onReady();
    }
  }

  private upload(slot: number, index: number) {
    const s = this.slots[slot];
    if (s.index === index) return;
    s.index = index;
    s.texture.image = this.decoded.get(index)!;
    s.texture.needsUpdate = true;
  }
}
