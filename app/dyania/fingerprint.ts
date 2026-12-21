// The fingerprint icon: shape and renderer from Goulielmos's sketch,
// with a build-up added so it can grow as the five parts slide in.

type RGB = [number, number, number];

export type Dot = {
  x: number;
  y: number;
  z: number;
  ring: number;
  band: number; // index into ACCENTS, or -1
  base: RGB; // the gradient colour
  accent: RGB | null; // the highlighted ridge colour, if any
  phase: number;
};

// [ring, from degrees, to degrees, colour]. Each covers ring and ring + 1.
// One accent per part: part i lights ACCENTS[i].
export const ACCENTS: [number, number, number, number][] = [
  [7, 240, 300, 0x4ee08a],
  [11, 205, 265, 0x4ee08a],
  [15, 280, 335, 0x8f9bff],
  [19, 225, 285, 0x8f9bff],
  [23, 260, 320, 0xffffff],
];

export const RINGS = 38;

export function buildDots(): Dot[] {
  const TAU = Math.PI * 2;
  const dots: Dot[] = [];
  let seed = 7;
  const rand = () => {
    seed = (seed + 1831565813) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  for (let ring = 0; ring < RINGS; ring++) {
    const r = 0.05 + 0.04 * ring;
    const n = Math.max(8, Math.floor((TAU * r) / 0.024));
    let skip = 0;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI;
      const deg = (a * 180) / Math.PI;
      const band = ACCENTS.findIndex(
        ([k, lo, hi]) => ring >= k && ring <= k + 1 && deg >= lo && deg <= hi,
      );
      if (band < 0) {
        if (skip) {
          skip--;
          continue;
        }
        if (rand() < 0.012) {
          skip = 2 + Math.floor(rand() * 4);
          continue;
        }
      }
      const w =
        r *
        (1 +
          0.05 * Math.sin(3 * a + ring * 0.35) +
          0.035 * Math.sin(5 * a - ring * 0.6));
      const x = 0.8 * w * Math.cos(a);
      const y = 0.08 + w * Math.sin(a) * 1.02;
      const edge = (x / 0.8) ** 2 + (y / 1.2) ** 2;
      if (edge > 1) continue;
      const z = 0.45 * (Math.sqrt(1 - edge) - 0.5);
      rand(); // delay, unused
      const phase = rand() * 6.28;
      rand();
      rand();
      rand();
      const shade = (y + 1.2) / 2.4;
      const base = [91 + 81 * shade, 183 + 53 * shade, 255 - 57 * shade].map(
        Math.round,
      ) as RGB;
      const accent =
        band < 0
          ? null
          : ([16, 8, 0].map((s) => (ACCENTS[band]![3] >> s) & 255) as RGB);
      dots.push({ x, y, z, ring, band, base, accent, phase });
    }
  }
  return dots;
}

const clamp = (v: number, l: number, h: number) => Math.max(l, Math.min(h, v));
export const smooth = (v: number) => {
  v = clamp(v, 0, 1);
  return v * v * (3 - 2 * v);
};

export type Surface = {
  W: number;
  H: number;
  frame: ImageData;
  bg: Uint8ClampedArray;
};

export function createSurface(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
): Surface | null {
  const cw = canvas.clientWidth;
  const ch = canvas.clientHeight;
  if (!cw || !ch) return null;
  const dpr = Math.min(
    Math.max(devicePixelRatio || 1, Math.min(3, 1410 / ch)),
    Math.sqrt(4000000 / (cw * ch)),
  );
  const W = (canvas.width = Math.round(cw * dpr));
  const H = (canvas.height = Math.round(ch * dpr));
  const frame = ctx.createImageData(W, H);
  const bg = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    const f = 1 - Math.pow(1 - y / H, 1.66);
    for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 4;
      const offset = 3.45 * f - 0.92 * Math.pow(x / W, 2);
      bg[k] = 14.86 + offset;
      bg[k + 1] = 16.76 + offset;
      bg[k + 2] = 20.24 + offset;
      bg[k + 3] = 255;
    }
  }
  return { W, H, frame, bg };
}

// build.rings: how many rings are drawn (fractional rings fade in).
// build.lit[i]: 0 to 1, how far accent i has lit up.
export function render(
  ctx: CanvasRenderingContext2D,
  { W, H, frame, bg }: Surface,
  dots: Dot[],
  time: number,
  build: { rings: number; lit: number[]; fade?: number },
  layout: { centerX: number; maxWidth: number; size?: number } = {
    centerX: 0.5,
    maxWidth: 1,
  },
) {
  const buf = frame.data;
  buf.set(bg);
  const rx = -0.030120787;
  const ry = -0.034132608;
  // layout.centerX: where the print's centre sits, as a share of the width.
  // layout.maxWidth: the most of the width the print may take.
  // layout.size: overall scale of the print.
  const unit =
    Math.min(Math.min(W / 1018, H / 1410) * 1.05, (W * layout.maxWidth) / 880) *
    (layout.size ?? 1);
  const cx = W * layout.centerX - 6 * unit;
  const cy = H / 2 - 10.32332 * unit;
  const sy = Math.sin(ry);
  const cyaw = Math.cos(ry);
  const sx = Math.sin(rx);
  const cp = Math.cos(rx);
  const scan = ((1.40228 + time * 0.572) % 2.6) - 1.3;
  const phi = -2.30432 + time * 1.1;

  for (const p of dots) {
    const shown = smooth((build.rings - p.ring) / (build.fade ?? 1));
    if (shown <= 0) continue;
    const lit = p.band >= 0 ? (build.lit[p.band] ?? 0) : 0;

    const x = p.x * cyaw + p.z * sy;
    const k = p.z * cyaw - p.x * sy;
    const y = p.y * cp + k * sx;
    const z = k * cp - p.y * sx;
    const perspective = unit / (1 - z / 5.63945032);
    const u = cx + x * 522.445683 * perspective;
    const v = cy + (y + 0.04620498) * 522.445683 * perspective;
    const near = clamp(z / 0.45 + 0.5, 0, 1);
    const diam =
      (2.5 + 1.4 * lit) *
      1.9 *
      perspective *
      (0.72 + 0.58 * near) *
      (0.4 + 0.6 * shown);
    const radius = diam * 0.5;
    if (u + radius < 0 || u - radius > W || v + radius < 0 || v - radius > H)
      continue;

    let a = 0.74 + 0.2 * Math.sin(phi + p.phase);
    a += 0.5 * Math.max(0, 1 - 10 * Math.abs(p.y - scan));
    a += 0.4 * lit;
    a = Math.min(1, a) * (0.56 + 0.44 * near) * shown;

    const [r0, g0, b0] = p.base;
    const [r1, g1, b1] = p.accent ?? p.base;
    const red = Math.min(255, (r0 + (r1 - r0) * lit) * 1.12);
    const green = Math.min(255, (g0 + (g1 - g0) * lit) * 1.12);
    const blue = Math.min(255, (b0 + (b1 - b0) * lit) * 1.12);
    const x0 = Math.max(0, Math.floor(u - radius));
    const x1 = Math.min(W, Math.ceil(u + radius));
    const y0 = Math.max(0, Math.floor(v - radius));
    const y1 = Math.min(H, Math.ceil(v + radius));
    const inv = 1.9 / diam;

    for (let j = y0; j < y1; j++) {
      const dy = (j + 0.5 - v) * inv;
      for (let l = x0; l < x1; l++) {
        const dx = (l + 0.5 - u) * inv;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist >= 0.95) continue;
        const opacity = Math.min(
          1,
          a * (smooth((0.5 - dist) * 5) + 0.2 * smooth((0.95 - dist) / 0.75)),
        );
        const idx = (j * W + l) * 4;
        buf[idx] = buf[idx]! + opacity * (red - buf[idx]!);
        buf[idx + 1] = buf[idx + 1]! + opacity * (green - buf[idx + 1]!);
        buf[idx + 2] = buf[idx + 2]! + opacity * (blue - buf[idx + 2]!);
      }
    }
  }
  ctx.putImageData(frame, 0, 0);
}
