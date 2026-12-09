/**
 * The vivid koi scene behind the page: ascii-koi's life-like fish — they glide
 * in from the edges, loiter and leave wakes in the water — on a canvas that
 * fills the head of the page, behind the header and the overview. The third
 * scene beside the koi pond and the ghost realm. Purely decoration: hidden
 * from assistive technology and taking no pointer events of its own.
 *
 * The engine (src/vendor/ascii-koi) sizes itself to the canvas, handles the
 * pointer and pauses while the canvas is off-screen or the tab is hidden, so
 * unlike lib/pond and lib/realm it needs no followLayout here.
 */

import { SCENE_FPS, sceneDpr } from "@/lib/pond"
import type { PondHandle } from "@/vendor/ascii-koi/index.js"

let handle: PondHandle | null = null

const root = document.documentElement

// One request for the engine, shared by the idle prefetch, the scene menu and
// the scene itself. Let go of if it fails, so a later attempt tries again.
let engine: Promise<typeof import("@/vendor/ascii-koi/index.js")> | null = null
const loadEngine = () =>
  (engine ??= import("@/vendor/ascii-koi/index.js").catch((e: unknown) => {
    engine = null
    throw e
  }))

/**
 * Paints the engine in the page's palette. The engine keeps shared glyph arrays
 * for its frame, so a switch rebuilds those once rather than per cell; the next
 * frame paints in the new colours. A no-op until the engine has loaded.
 */
export function setKoiTheme(dark: boolean) {
  if (!engine) return
  void engine.then((mod) => {
    mod.setKoiTheme(dark)
    mod.setWaterTheme(dark)
    mod.setWaterGlyphs()
  })
}

/** Fetches the koi engine ahead of need, so switching to it does not wait. */
export function preloadKoi() {
  loadEngine().catch(() => {})
}

/**
 * Starts the koi on `canvas`. Returns what stops it. The engine is fetched
 * apart from the page (see preloadKoi): the fish can arrive a moment after
 * the figures.
 */
export function startKoi(canvas: HTMLCanvasElement, followMouse = false, hideKoi = false): () => void {
  let stopped = false
  void loadEngine().then((mod) => {
    if (stopped) return
    const dark = root.classList.contains("dark")
    mod.setKoiTheme(dark)
    mod.setWaterTheme(dark)
    mod.setWaterGlyphs()
    handle = mod.mountPond(canvas, {
      // A narrow grid (under 64 columns) gets half-size koi, as upstream.
      // A plain Pond has no `cell()` layer: the renderer paints only the
      // drifting surface glyphs. Narrow-screen `no_koi` keeps that water live
      // while dropping the swimmers (and their simulation cost).
      scene: hideKoi
        ? (cols, rows) => new mod.Pond(cols, rows)
        : (cols, rows) => new mod.KoiSim(cols, rows, cols < 64 ? 0.5 : 1),
      className: "koi",
      fps: SCENE_FPS,
      maxDpr: sceneDpr,
      // Show the water surface (source site's look): koi wakes and pointer
      // splashes draw `·˙~≈` ripples on open water. The theme's `.koi` CSS gives
      // it the same bottom fade as the other scenes.
      ripples: true,
      // Calm water still carries a faint, slowly drifting tone field, as on
      // xiao.sh, so the surface reads as water between the koi's wakes.
      ambient: 1,
      // Pointer splashes are listened for on the window (the canvas itself is
      // pointer-events:none); skip pointers over the page's clickable elements.
      ignore: 'a, button, input, textarea, select, label, [role="button"], [data-slot="card"], [data-pond-ignore], [data-sky-ignore]',
      // Host toggle (`koi_follow`): fish circle the pointer instead of fleeing it.
      followMouse,
    })
  })
  return () => {
    stopped = true
    handle?.destroy()
    handle = null
  }
}
