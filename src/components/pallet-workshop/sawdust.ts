import * as THREE from "three";

const POOL = 320;

/**
 * Pooled sawdust puffs: a part lands, a little cloud of fine pine dust kicks
 * out along the floor, hangs for a moment and settles. One draw call; particles
 * fade through a per-vertex alpha.
 */
export class Sawdust {
  readonly points: THREE.Points;
  private pos = new Float32Array(POOL * 3);
  private vel = new Float32Array(POOL * 3);
  private col = new Float32Array(POOL * 4);
  private age = new Float32Array(POOL);
  private life = new Float32Array(POOL);
  private next = 0;
  private live = 0;
  private sprite: THREE.CanvasTexture;
  private seed = 99;

  constructor() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("color", new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const x = c.getContext("2d");
    if (x) {
      const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.4, "rgba(255,255,255,0.6)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = g;
      x.fillRect(0, 0, 64, 64);
    }
    this.sprite = new THREE.CanvasTexture(c);
    const mat = new THREE.PointsMaterial({
      // About 4 px (CSS) at the default camera distance; smaller grains vanish between pixels.
      size: 0.026,
      map: this.sprite,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    for (let i = 0; i < POOL; i++) this.pos[i * 3 + 1] = -10;
  }

  private rnd() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  /** Puff of `count` grains around (x, y, z), pushed out along the edges of a footprint of sx × sz metres (under the part it would stay hidden). */
  emit(x: number, y: number, z: number, sx: number, sz: number, count = 16) {
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % POOL;
      const along = this.rnd() - 0.5;
      const side = this.rnd() < 0.5 ? -0.5 : 0.5;
      const onLongX = this.rnd() < sx / (sx + sz);
      const ox = (onLongX ? along : side) * sx;
      const oz = (onLongX ? side : along) * sz;
      this.pos.set([x + ox, y + this.rnd() * 0.004, z + oz], i * 3);
      // Away from that edge, with some spread.
      const a = Math.atan2(onLongX ? side : 0, onLongX ? 0 : side) + (this.rnd() - 0.5) * 1.6;
      const sp = 0.12 + this.rnd() * 0.3;
      this.vel.set([Math.cos(a) * sp, 0.12 + this.rnd() * 0.32, Math.sin(a) * sp], i * 3);
      const tone = 0.86 + this.rnd() * 0.14;
      this.col.set([0.93 * tone, 0.82 * tone, 0.62 * tone, 0], i * 4);
      this.age[i] = 0;
      this.life[i] = 0.7 + this.rnd() * 0.8;
    }
    this.live = Math.max(this.live, 1);
  }

  /** Advances the puffs; returns whether anything is still in the air (keep rendering). */
  update(dt: number) {
    if (!this.live) return false;
    const drag = Math.exp(-3.2 * dt);
    let alive = 0;
    for (let i = 0; i < POOL; i++) {
      if (this.life[i] <= 0) continue;
      this.age[i] += dt;
      const t = this.age[i] / this.life[i];
      if (t >= 1) {
        this.life[i] = 0;
        this.col[i * 4 + 3] = 0;
        this.pos[i * 3 + 1] = -10;
        continue;
      }
      alive++;
      const j = i * 3;
      this.vel[j] *= drag;
      this.vel[j + 1] = this.vel[j + 1] * drag - 0.42 * dt;
      this.vel[j + 2] *= drag;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] = Math.max(0.001, this.pos[j + 1] + this.vel[j + 1] * dt);
      this.pos[j + 2] += this.vel[j + 2] * dt;
      // Quick fade-in, long fade-out.
      this.col[i * 4 + 3] = Math.min(1, t * 12) * Math.pow(1 - t, 1.6) * 0.75;
    }
    this.live = alive;
    const g = this.points.geometry;
    g.getAttribute("position").needsUpdate = true;
    g.getAttribute("color").needsUpdate = true;
    return alive > 0;
  }

  dispose() {
    this.points.removeFromParent();
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
    this.sprite.dispose();
  }
}
