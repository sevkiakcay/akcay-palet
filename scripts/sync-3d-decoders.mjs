#!/usr/bin/env node
// Copies the Draco and Basis (KTX2) decoders that ship with `three` into
// public/, so compressed .glb models decode from our own origin instead of a
// CDN. Run after upgrading `three`:  npm run sync:decoders
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const libs = join(root, "node_modules/three/examples/jsm/libs");
const files = [
  ["draco/gltf/draco_decoder.wasm", "draco/draco_decoder.wasm"],
  ["draco/gltf/draco_wasm_wrapper.js", "draco/draco_wasm_wrapper.js"],
  ["basis/basis_transcoder.wasm", "basis/basis_transcoder.wasm"],
  ["basis/basis_transcoder.js", "basis/basis_transcoder.js"],
];
for (const [from, to] of files) {
  const dest = join(root, "public", to);
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(join(libs, from), dest);
  console.log(`public/${to}`);
}
