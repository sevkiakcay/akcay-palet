import * as THREE from "three";
import type { NumericKey, PartKind } from "@/lib/pallet/model";
import type { BuiltPallet } from "./workshop-pallet";

/** Industrial orange, used only for the callout lines. */
export const CALLOUT_COLOR = 0xc86432;

/** What the visitor is pointing at in the specs panel. */
export type CalloutFocus = NumericKey | null;

const PART_OF: Partial<Record<NumericKey, PartKind>> = {
  topN: "top",
  topW: "top",
  topT: "top",
  blkX: "block",
  blkZ: "block",
  blkH: "block",
  crsW: "cross",
  crsT: "cross",
  strN: "stringer",
  strH: "stringer",
  strT: "stringer",
  botN: "bottom",
  botW: "bottom",
  botT: "bottom",
};

const HEIGHT_FIELDS: NumericKey[] = ["topT", "blkH", "crsT", "strH", "botT"];

function lineMat(opacity: number) {
  return new THREE.LineBasicMaterial({ color: CALLOUT_COLOR, transparent: true, opacity, depthTest: false, fog: false });
}

/**
 * Builds the callout overlay for a spec field: dimension lines with ticks for
 * length, width and height, and an x-ray wireframe of the parts the field
 * sizes. `highlightTop` outlines one board from the top-deck editor. Returns
 * null when there is nothing to show.
 */
export function buildCallouts(pallet: BuiltPallet, focus: CalloutFocus, highlightTop: number) {
  const { L, W, H } = pallet.layout.size;
  const group = new THREE.Group();
  group.renderOrder = 10;
  const own: { dispose: () => void }[] = [];
  const pts: number[] = [];
  const o = 0.07;
  const tick = 0.022;
  const seg = (a: number[], b: number[]) => pts.push(...a, ...b);

  if (focus === "L") {
    const z = W / 2 + o;
    seg([-L / 2, 0.002, z], [L / 2, 0.002, z]);
    for (const x of [-L / 2, L / 2]) {
      seg([x, 0.002, z - tick], [x, 0.002, z + tick]);
      seg([x, 0.002, W / 2], [x, 0.002, z + tick * 0.5]);
    }
  }
  if (focus === "W") {
    const x = L / 2 + o;
    seg([x, 0.002, -W / 2], [x, 0.002, W / 2]);
    for (const z of [-W / 2, W / 2]) {
      seg([x - tick, 0.002, z], [x + tick, 0.002, z]);
      seg([L / 2, 0.002, z], [x + tick * 0.5, 0.002, z]);
    }
  }
  if (focus && HEIGHT_FIELDS.includes(focus)) {
    const x = -L / 2 - o;
    const z = W / 2;
    seg([x, 0, z], [x, H, z]);
    for (const y of [0, H]) seg([x - tick, y, z], [x + tick, y, z]);
  }
  if (pts.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const m = lineMat(0.95);
    own.push(g, m);
    group.add(new THREE.LineSegments(g, m));
  }

  const kind = focus ? PART_OF[focus] : undefined;
  const tops = pallet.parts.filter((b) => b.part.kind === "top");
  const outlined = [
    ...(kind ? pallet.parts.filter((b) => b.part.kind === kind) : []),
    ...(highlightTop >= 0 && tops[highlightTop] ? [tops[highlightTop]] : []),
  ];
  if (outlined.length) {
    const edgeMat = lineMat(0.85);
    own.push(edgeMat);
    for (const b of outlined) {
      const s = b.part.size;
      const box = new THREE.BoxGeometry(s[0] + 0.003, s[1] + 0.003, s[2] + 0.003);
      const edges = new THREE.EdgesGeometry(box);
      box.dispose();
      own.push(edges);
      const line = new THREE.LineSegments(edges, edgeMat);
      // Follow the part (it may still be settling from an animation).
      line.position.copy(b.mesh.position);
      line.rotation.copy(b.mesh.rotation);
      line.userData.follow = b.mesh;
      group.add(line);
    }
  }
  if (!group.children.length) return null;
  return {
    group,
    /** Keeps outlines on their parts while those animate. */
    sync: () =>
      group.children.forEach((c) => {
        const m = c.userData.follow as THREE.Object3D | undefined;
        if (m) {
          c.position.copy(m.position);
          c.rotation.copy(m.rotation);
        }
      }),
    setOpacity: (k: number) =>
      group.children.forEach((c) => {
        const m = (c as THREE.LineSegments).material as THREE.LineBasicMaterial;
        m.opacity = k * (c.userData.follow ? 0.85 : 0.95);
      }),
    dispose: () => {
      group.removeFromParent();
      own.forEach((x) => x.dispose());
    },
  };
}

export type Callouts = NonNullable<ReturnType<typeof buildCallouts>>;
