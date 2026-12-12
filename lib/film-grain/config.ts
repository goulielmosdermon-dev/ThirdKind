export type RGB = readonly [number, number, number];
export type FilmGrainOptions = {
  monochrome?: boolean;
  stock?: '50D' | '250D' | '500T';
  /** Mean crystal radius in microns on a 24.9 mm-wide Super 35 negative. */
  grainSize?: RGB;
  grainStrength?: RGB;
  shadows?: number;
  midtones?: number;
  highlights?: number;
  /** Width of the negative in microns: 24900 is Super 35, 10260 is 16 mm.
   *  A smaller gauge enlarges the grain relative to the frame. */
  gauge?: number;
  /** Scan point-spread standard deviation, in negative microns. */
  softness?: number;
  seed?: number;
};

// Tunable aesthetic presets, not measured profiles of specific film stocks.
const presets = {
  '50D': { size: [0.35, 0.25, 0.5], strength: [0.28, 0.24, 0.32], softness: 3 },
  '250D': { size: [0.7, 0.5, 1], strength: [0.38, 0.3, 0.44], softness: 4 },
  '500T': { size: [1.2, 0.9, 1.7], strength: [0.48, 0.4, 0.56], softness: 5 },
} satisfies Record<string, { size: RGB; strength: RGB; softness: number }>;

function bounded(value: number, min: number, max: number) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
}

export function resolveGrain(options: FilmGrainOptions = {}) {
  const preset = presets[options.stock ?? '250D'];
  return {
    monochrome: options.monochrome ?? false,
    size: (options.grainSize ?? preset.size).map((value) =>
      bounded(value, 0.1, 2),
    ),
    strength: (options.grainStrength ?? preset.strength).map((value) =>
      bounded(value, 0, 2),
    ),
    response: [
      bounded(options.shadows ?? 1.2, 0, 3),
      bounded(options.midtones ?? 1, 0, 3),
      bounded(options.highlights ?? 0.25, 0, 3),
    ],
    softness: bounded(options.softness ?? preset.softness, 0, 20),
    gauge: bounded(options.gauge ?? 24900, 1000, 70000),
    seed: (options.seed ?? 7319) >>> 0,
  };
}
