"use client";

import { useMemo } from "react";
import { Line } from "@react-three/drei";
import * as THREE from "three";

/** Industrial orange, reserved for dimension and callout lines. */
export const DIM_COLOR = "#c86432";
/** How far the deck-board callout stands above the deck, metres. */
export const BOARD_LEADER = 0.09;
/** Gap between the pallet's edge and its dimension line, metres. */
export const DIM_OFFSET = 0.08;

/** Dimension lines with end ticks on the floor (length, width) and at the front-left corner (height). */
export function DimensionLines({ size, visible = true, opacity = 1, board = false }: { size: { L: number; W: number; H: number }; visible?: boolean; opacity?: number; /** Also a leader up from the back deck board, for its thickness label. */ board?: boolean }) {
  const { L, W, H } = size;
  const segs = useMemo(() => {
    const o = DIM_OFFSET;
    const tick = 0.025;
    const p = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const zf = W / 2 + o;
    const xr = L / 2 + o;
    const xl = -L / 2 - o;
    return [
      p(-L / 2, 0.001, zf), p(L / 2, 0.001, zf),
      p(-L / 2, 0.001, zf - tick), p(-L / 2, 0.001, zf + tick),
      p(L / 2, 0.001, zf - tick), p(L / 2, 0.001, zf + tick),
      p(xr, 0.001, -W / 2), p(xr, 0.001, W / 2),
      p(xr - tick, 0.001, -W / 2), p(xr + tick, 0.001, -W / 2),
      p(xr - tick, 0.001, W / 2), p(xr + tick, 0.001, W / 2),
      p(xl, 0, W / 2), p(xl, H, W / 2),
      p(xl - tick, 0, W / 2), p(xl + tick, 0, W / 2),
      p(xl - tick, H, W / 2), p(xl + tick, H, W / 2),
      ...(board
        ? [
            p(L * 0.3, H, -W / 2 + 0.05), p(L * 0.3, H + BOARD_LEADER, -W / 2 + 0.05),
            p(L * 0.3 - tick, H + 0.001, -W / 2 + 0.05), p(L * 0.3 + tick, H + 0.001, -W / 2 + 0.05),
          ]
        : []),
    ];
  }, [L, W, H, board]);
  return <Line points={segs} segments color={DIM_COLOR} lineWidth={1.4} visible={visible && opacity > 0.01} transparent opacity={opacity} />;
}

