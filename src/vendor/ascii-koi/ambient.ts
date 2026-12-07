// Ambient water surface — a faithful port of the tone field that xiao.sh draws
// on calm water. The character/colour tables are the same as ascii-pond's; what
// makes the source site's surface look like water is this field: a Worley
// (cellular) distance field warped by layered sines, quantised into four tone
// bands, advanced a few rows per frame on a 60s phase loop. It is deliberately
// its own module: the upstream koi engine has no ambient surface at all.

// Tunables, matching the source site's tuning.
const QN = 26;       // cellular grid scale
const CD = 0.42;     // feature-point jitter
const DI = 7;        // large warp amplitude
const NC = 15;       // large warp wavelength
const OI = 3;        // fine warp amplitude
const HC = 5.5;      // fine warp wavelength
const N2 = 1.6;      // fine ripple amplitude
const A2 = 60000;    // phase cycle: 60 seconds
const UC = 0.9;      // horizontal cell squish (chars are ~2:1 tall)
const WR = [0.7, 2, 5.5]; // tone band thresholds → 0 (calm), 1, 2, 3
const NB = 6;        // rows refreshed per frame

// Hash → [0,1), deterministic per lattice point.
function hash(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

/**
 * The ambient tone field for one canvas. `step` advances it a few rows; `tone`
 * reads the quantised band (0–3) at a cell. Recreated when the grid size changes.
 */
export class AmbientField {
  readonly tones: Uint8Array;
  private reduced: boolean;
  private at = -1;
  private row = 0;
  private phase = 0;
  private first = true;

  // module-scoped scratch, shared across instances but only one field is drawn at a time
  private dn = 0;
  private bl = 0;
  private od = 0;
  private sd = 1;
  private cc = 0;
  private dc = 0;
  private xn = 0;
  private oc = new Float64Array(0);
  private pr = new Float64Array(0);
  private rc = new Float64Array(0);
  private tf = new Float64Array(0);
  private ef = new Float64Array(0);
  private zc = new Float64Array(0);
  private nf = new Float64Array(0);

  constructor(cols: number, rows: number, reduced: boolean) {
    this.reduced = reduced;
    this.tones = new Uint8Array(cols * rows);
    this.row = rows; // force a full first build
    this.dn = cols;
    this.bl = rows;
  }

  /** Rebuild lattice buffers for a new grid; resets the scan. */
  resize(cols: number, rows: number): void {
    if (this.tones.length !== cols * rows) {
      // tones is readonly; contents are overwritten by the next full scan anyway
      (this as { tones: Uint8Array }).tones = new Uint8Array(cols * rows);
      this.row = rows;
      this.at = -1;
    }
    this.dn = cols;
    this.bl = rows;
  }

  private init(phase: number, aspect: number): void {
    const { dn, bl } = this;
    this.od = phase;
    this.sd = aspect;
    const cx = dn * 0.5;
    const cy = bl * 0.5 * aspect;
    const rad = Math.sqrt(cx * cx + cy * cy);

    const u = DI + OI;
    this.cc = Math.floor(((cx - rad) * UC - u) / QN) - 2;
    this.dc = Math.floor((cy - rad - u) / QN) - 2;
    this.xn = Math.floor(((cx + rad) * UC + u) / QN) + 2 - this.cc + 1;
    const h = Math.floor((cy + rad + u) / QN) + 2 - this.dc + 1;
    const cells = this.xn * h;
    if (this.oc.length !== cells) {
      this.oc = new Float64Array(cells);
      this.pr = new Float64Array(cells);
    }
    for (let o = 0; o < cells; o += 1) {
      const r = this.cc + (o % this.xn);
      const m = this.dc + Math.floor(o / this.xn);
      const p = hash(r, m) * 6.2832;
      this.oc[o] = (r + 0.5 + CD * Math.sin(phase * 0.9 + p)) * QN;
      this.pr[o] = (m + 0.5 + CD * Math.cos(phase * 0.7 + p * 1.7)) * QN;
    }

    if (this.rc.length !== dn) {
      this.rc = new Float64Array(dn);
      this.tf = new Float64Array(dn);
      this.ef = new Float64Array(dn);
    }
    if (this.zc.length !== bl) {
      this.zc = new Float64Array(bl);
      this.nf = new Float64Array(bl);
    }
    for (let o = 0; o < dn; o += 1) {
      const r = o + 1 - 0.5;
      this.rc[o] = r * UC;
      this.tf[o] = OI * Math.sin(r / HC - phase * 0.6);
      this.ef[o] = DI * Math.cos(r / NC + phase * 0.8);
    }
    for (let o = 0; o < bl; o += 1) {
      const r = (o + 1 - 0.5) * aspect;
      this.zc[o] = DI * Math.sin(r / NC + phase);
      this.nf[o] = OI * Math.cos(r / HC + phase * 1.1);
    }
  }

  private noise(x: number, y: number): number {
    const phase = this.od;
    const a = x + 1 - 0.5;
    const l = (y + 1 - 0.5) * this.sd;
    // no swirl (source uses $r=0 for the ambient field)
    const i = this.rc[x] + this.zc[y] + this.tf[x];
    const u = l + this.ef[x] + this.nf[y];
    const cx = Math.floor(i / QN);
    const cy = Math.floor(u / QN);
    let near = Infinity;
    let second = Infinity;
    for (let d = cy - 1; d <= cy + 1; d += 1) {
      for (let h = cx - 1; h <= cx + 1; h += 1) {
        const b = (d - this.dc) * this.xn + (h - this.cc);
        const fx = this.oc[b] - i;
        const fy = this.pr[b] - u;
        const dist = fx * fx + fy * fy;
        if (dist < near) {
          second = near;
          near = dist;
        } else if (dist < second) {
          second = dist;
        }
      }
    }
    const fine = N2 * Math.sin(a * 0.61 + l * 0.23 + phase * 1.3) * Math.cos(l * 0.47 - a * 0.19 - phase * 0.9);
    return (Math.sqrt(second) - Math.sqrt(near)) * 0.5 + fine;
  }

  private band(x: number, y: number): number {
    const p = Math.fround(this.noise(x, y));
    return p < WR[0] ? 0 : p < WR[1] ? 1 : p < WR[2] ? 2 : 3;
  }

  /**
   * Advance the scan by a few rows. `now` is a wall clock in ms; on a slow
   * clock the field only advances when enough time has passed, so the surface
   * drifts slowly rather than boiling.
   */
  step(now: number, aspect: number): void {
    const n = this.bl;
    if (this.row >= n && (this.at < 0 || (!this.reduced && now - this.at >= Math.max(100, this.dn * n / 250)))) {
      this.row = 0;
      this.phase = this.reduced ? 1.7 : (now / A2) * Math.PI * 2;
      this.first = this.at < 0;
      this.at = now;
    }
    if (this.row >= n) return;
    this.init(this.phase, aspect);
    const end = this.first ? n : Math.min(n, this.row + Math.ceil(n / NB));
    for (let r = this.row; r < end; r += 1) {
      for (let m = 0; m < this.dn; m += 1) {
        this.tones[r * this.dn + m] = this.band(m, r);
      }
    }
    this.row = end;
  }

  tone(x: number, y: number): number {
    return this.tones[y * this.dn + x];
  }
}
