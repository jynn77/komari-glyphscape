// Vendored from i098/ascii-koi (Apache-2.0) and i098/ascii-pond (Apache-2.0).
// The koi swim on a water field; the renderer paints both as monospace glyphs.
// Patched for this theme: dual light/dark palettes, an fps cap, a dpr cap and a
// canvas class hook. See README.md beside this file.
export { mountPond, setWaterGlyphs, type Glyph, type Scene, type MountOptions, type PondHandle } from "./field.ts";
export { KoiSim, setKoiTheme } from "./koi.ts";
export { setWaterTheme, Pond } from "./pond.ts";
