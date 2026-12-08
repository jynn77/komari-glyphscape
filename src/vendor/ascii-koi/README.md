# ascii-koi (vendored)

Life-like ASCII koi swimming on an ASCII water field, with wakes, lily pads and
pointer steering. The scene used on https://xiao.sh/ — the fish glide in from the
edges, loiter and leave ripples, rather than drifting on fixed loops.

## Sources

- **ascii-koi** — https://github.com/i098/ascii-koi (Apache-2.0), `src/koi.ts`
- **ascii-pond** — https://github.com/i098/ascii-pond (Apache-2.0), `src/pond.ts`
  and `src/mount.ts` (here `field.ts`, the canvas renderer ascii-koi builds on)

Both are by Jerry Xiao (i098). The full Apache-2.0 text is in `LICENSE`.

## Files

- `pond.ts` — the damped wave field (pure math, typed arrays, no DOM).
- `koi.ts` — `KoiSim`: koi kinematics, raster and lily pads over the field.
- `field.ts` — the canvas renderer that paints a `Scene` as monospace glyphs.
- `index.ts` — the surface this theme imports.

## Patches applied for Glyphscape

Marked `[patch]` in the source. All are presentation hooks; the simulation is
otherwise upstream as of 2026-11.

1. **Dual palettes.** `setWaterTheme(dark)` (pond.ts) and `setKoiTheme(dark)`
   (koi.ts) switch between the original ink-green night pond and a warm-paper
   white-and-vermilion palette that matches this theme's light mode. `setWaterGlyphs()`
   (field.ts) rebuilds the wave glyphs after a water palette switch. Glyph arrays
   are shared per frame, so switching happens once, not per cell.
2. **fps cap** (`MountOptions.fps`): thin to a target rate while feeding the real
   elapsed time to `scene.step`, so speed and the wave clock stay frame-rate
   independent. The theme uses 30fps.
3. **dpr cap** (`MountOptions.maxDpr`): a number or a function read on each resize,
   so a phone does not paint four times the glyphs.
4. **className** (`MountOptions.className`): lets the host style the canvas like
   its other scenes (bottom fade, text halo).

Local import paths (`./pond.ts`, `./field.ts`) replace the upstream `ascii-pond`
package specifier; no npm dependency is needed.
