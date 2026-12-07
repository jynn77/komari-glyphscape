// Canvas renderer: draws a scene (the water, or water plus whatever swims in it) as
// monospace glyphs on a canvas, sized to its box, driven by the pointer.
import { DOWN_AMP, MOVE_AMP, POND_BG_HEX, Pond, WATER_CP, WATER_CREST_HEX, WATER_TROUGH_HEX, waterBucket } from "./pond.ts";

// one glyph and its CSS color; scenes return shared instances, so a frame allocates nothing
export type Glyph = { readonly ch: string; readonly color: string };

// Anything the renderer can draw: a wave field plus an optional layer over it.
export interface Scene {
  readonly W: number;
  readonly H: number;
  readonly field: Float32Array;
  mouse?: { x: number; y: number } | null;
  splash(x: number, y: number, amp: number): void;
  step(deltaMs: number): void;
  // the glyph a cell shows above the water, or null for open water
  cell?(x: number, y: number): Glyph | null;
}

export interface MountOptions {
  // glyph size in CSS px (default 14)
  fontSize?: number;
  // row height as a multiple of fontSize (default 1.2)
  lineHeight?: number;
  fontFamily?: string;
  // canvas fill behind the glyphs (default the pond floor, "#030c0d"); "transparent" clears
  background?: string;
  // pointer input: splashes, and swimmers steer away from the pointer (default true)
  interactive?: boolean;
  // draw the waves; off by default, so the surface stays clear (default false)
  ripples?: boolean;
  // draw one still frame and never animate (default: the prefers-reduced-motion setting)
  reducedMotion?: boolean;
  // builds the scene for a grid; called again on every resize (default: plain water)
  scene?: (cols: number, rows: number) => Scene;
  // [patch] Most frames drawn a second; 0 for every display frame.
  fps?: number;
  // [patch] Highest device pixel ratio drawn at (default 2), or a function read on each resize.
  maxDpr?: number | (() => number);
  // [patch] CSS class put on the canvas, so the host page can style it like its other scenes.
  className?: string;
  // [patch] CSS selector for clickable elements the pointer splashes ignore, so
  // moving over cards/buttons doesn't splash behind them (matches the pond scene).
  ignore?: string;
  // [patch] Ambient surface tones: faint, slowly drifting `·˙~≈` on otherwise
  // calm water, as on the source site. 0 disables (default); >0 is the density.
  ambient?: number;
}

export interface PondHandle {
  destroy(): void;
}

// [patch] Water glyphs are rebuilt on a palette switch (see setWaterGlyphs).
let CREST: Glyph[] = WATER_CP.map((cp, b) => ({ ch: String.fromCharCode(cp), color: WATER_CREST_HEX[b] }));
let TROUGH: Glyph[] = WATER_CP.map((cp, b) => ({ ch: String.fromCharCode(cp), color: WATER_TROUGH_HEX[b] }));
export function setWaterGlyphs(): void {
  CREST = WATER_CP.map((cp, b) => ({ ch: String.fromCharCode(cp), color: WATER_CREST_HEX[b] }));
  TROUGH = WATER_CP.map((cp, b) => ({ ch: String.fromCharCode(cp), color: WATER_TROUGH_HEX[b] }));
  AMBIENT = WATER_CP.map((cp, b) => ({ ch: String.fromCharCode(cp), color: WATER_CREST_HEX[Math.max(1, b)] }));
}
// [patch] Ambient surface glyphs: the faintest water tones, reused by the drift
// field so calm water still shows scattered, slowly moving `·˙~≈` as on xiao.sh.
let AMBIENT: Glyph[] = WATER_CP.map((cp, b) => ({ ch: String.fromCharCode(cp), color: WATER_CREST_HEX[Math.max(1, b)] }));
const STILL_MS = 6000; // a reduced-motion still shows the scene this far in (koi have swum in)

// [patch] Deterministic, allocation-free ambient tone at a cell. Two crossed
// traveling waves pick sparse clusters; the rest stays open water. `t` is ms.
function ambientTone(x: number, y: number, t: number, density: number): number {
  const p = t * 0.00045; // slow drift
  // smooth field in [-1,1]; cells drift diagonally so clusters wander
  const v = Math.sin(x * 0.55 + y * 0.31 + p * 2.1) * 0.55
          + Math.sin(x * 0.19 - y * 0.47 - p * 1.3) * 0.35
          + Math.sin((x + y) * 0.12 + p * 0.7) * 0.25;
  // only the crests of the field carry a glyph; scale by density so the
  // surface stays open water rather than a wall of characters
  const cut = 0.62 - Math.min(0.42, density * 0.16);
  if (v < cut) return 0;
  const band = (v - cut) / (1 - cut);
  return band > 0.6 ? 3 : band > 0.32 ? 2 : 1;
}

// Mount on a <canvas>, or on any element (a canvas is added that fills it). The grid follows
// the box size; drawing pauses while the canvas is off-screen or the tab is hidden.
export function mountPond(target: HTMLElement, options: MountOptions = {}): PondHandle {
  const fontSize = options.fontSize ?? 14;
  const lineH = fontSize * (options.lineHeight ?? 1.2);
  const font = `${fontSize}px ${options.fontFamily ?? "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"}`;
  // [patch] Read the floor colour at draw time. POND_BG_HEX is a live binding that
  // setWaterTheme() swaps with the palette; caching it here left a dark floor under
  // the light scene until the canvas was remounted (dark floor + pale fish = odd).
  const background = () => options.background ?? POND_BG_HEX;
  const makeScene = options.scene ?? ((cols: number, rows: number) => new Pond(cols, rows));
  const reduced = options.reducedMotion ?? window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const ripples = options.ripples ?? false;

  const own = !(target instanceof HTMLCanvasElement);
  const canvas = own ? document.createElement("canvas") : (target as HTMLCanvasElement);
  if (own) {
    canvas.style.cssText = "display:block;width:100%;height:100%;";
    target.appendChild(canvas);
  }
  // [patch] Let the host class the canvas like its other scenes.
  if (options.className) canvas.className = options.className;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;

  let cellW = fontSize * 0.6;
  let scene: Scene = makeScene(1, 1);
  let cols = 0;
  let rows = 0;

  function resize() {
    const box = canvas.getBoundingClientRect();
    const cap = typeof options.maxDpr === "function" ? options.maxDpr() : (options.maxDpr ?? 2);
    const dpr = Math.min(window.devicePixelRatio || 1, cap);
    canvas.width = Math.max(1, Math.round(box.width * dpr));
    canvas.height = Math.max(1, Math.round(box.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = font;
    ctx.textBaseline = "middle";
    cellW = ctx.measureText("M").width || fontSize * 0.6;
    const c = Math.floor(box.width / cellW);
    const r = Math.floor(box.height / lineH);
    // a new grid resets the scene, so anything swimming re-enters from the edges
    if (c !== cols || r !== rows) {
      cols = c;
      rows = r;
      scene = makeScene(cols, rows);
      if (reduced) for (let t = 0; t < STILL_MS; t += 33) scene.step(33);
    }
    draw();
  }

  // [patch] Wall clock for the ambient drift; advanced in frame() so a still
  // (reduced-motion) frame freezes at a pleasant, deterministic phase.
  let sceneMs = 0;
  const ambient = options.ambient ?? 0;

  function draw() {
    const bg = background();
    if (bg === "transparent") ctx.clearRect(0, 0, canvas.width, canvas.height);
    else {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    const { W, field } = scene;
    const w = Math.min(cols, W);
    const h = Math.min(rows, scene.H);
    for (let y = 0; y < h; y += 1) {
      const py = (y + 0.5) * lineH;
      for (let x = 0; x < w; x += 1) {
        let g = scene.cell?.(x, y) ?? null;
        if (!g) {
          let b = 0;
          let v = 0;
          if (ripples) {
            v = field[y * W + x];
            b = waterBucket(v < 0 ? -v : v);
          }
          if (b > 0) g = (v > 0 ? CREST : TROUGH)[b];
          // [patch] Calm water: a faint, drifting tone field so the surface reads
          // as water even between wakes (the source site's ambient characters).
          else if (ambient > 0) {
            const a = ambientTone(x, y, sceneMs, ambient);
            if (a === 0) continue;
            g = AMBIENT[a];
          } else continue;
        }
        if (!g) continue;
        ctx.fillStyle = g.color;
        ctx.fillText(g.ch, x * cellW, py);
      }
    }
  }

  // [patch] pointer → ripples. The canvas carries `pointer-events:none` so it can
  // sit behind the page's content, so listening on it directly never fires.
  // Listen on the window instead (as the pond scene and the source site do), map
  // client coords into the canvas via getBoundingClientRect, and ignore pointers
  // over clickable elements so hovering a card doesn't splash behind it.
  let lastX = -1;
  let lastY = -1;
  let moveN = 0;
  const cellOf = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: Math.floor((e.clientX - r.left) / cellW), y: Math.floor((e.clientY - r.top) / lineH), rect: r };
  };
  const ignored = (e: PointerEvent) => {
    if (!options.ignore) return false;
    const el = e.target;
    return el instanceof Element && !!el.closest(options.ignore);
  };
  const onMove = (e: PointerEvent) => {
    const c = cellOf(e);
    // outside the canvas box → no interaction at all
    if (c.x < 0 || c.y < 0 || c.x >= cols || c.y >= rows) {
      scene.mouse = null;
      return;
    }
    if (ignored(e)) {
      scene.mouse = null;
      return;
    }
    scene.mouse = c;
    if (c.x === lastX && c.y === lastY) return;
    lastX = c.x;
    lastY = c.y;
    if (moveN++ % 2 === 0) scene.splash(c.x, c.y, MOVE_AMP);
  };
  const onDown = (e: PointerEvent) => {
    if (ignored(e)) return;
    const c = cellOf(e);
    if (c.x < 0 || c.y < 0 || c.x >= cols || c.y >= rows) return;
    scene.splash(c.x, c.y, DOWN_AMP);
  };
  const onLeave = () => {
    scene.mouse = null;
  };
  const interactive = !reduced && options.interactive !== false;
  if (interactive) {
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("blur", onLeave);
  }

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  // rAF already stops in hidden tabs; the observer also stops it while scrolled away.
  // [patch] Thin to fps when set, carrying the elapsed time into scene.step so the
  // koi keep their real-world speed and the wave clock stays on its 33ms ticks.
  let raf = 0;
  let last = 0;
  const minGap = options.fps && options.fps > 0 ? 1000 / options.fps : 0;
  let acc = 0;
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const dt = last ? now - last : 0;
    last = now;
    acc += dt;
    if (minGap && acc + 0.5 < minGap) return;
    const elapsed = acc;
    acc = 0;
    scene.step(elapsed);
    sceneMs += elapsed;
    draw();
  }
  const io = new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(raf);
    last = 0;
    acc = 0;
    if (entry.isIntersecting && !reduced) raf = requestAnimationFrame(frame);
  });
  io.observe(canvas);

  return {
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      if (interactive) {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerdown", onDown);
        window.removeEventListener("blur", onLeave);
      }
      if (own) canvas.remove();
    },
  };
}
