'use client';

import { useEffect, useRef } from 'react';

import {
  ACCENTS,
  RINGS,
  buildDots,
  createSurface,
  render,
  smooth,
  type Surface,
} from './fingerprint';

// The fingerprint icon. progress (0 to 1) builds it: a small core at 0, ring
// by ring outwards, each coloured ridge lighting as the rings reach it, and
// complete at 1. It fills its canvas (background included) and keeps
// pulsing on its own.
const FADE = 3; // rings fade in over this many rings, so growth reads as a sweep
const CORE = 5; // rings already drawn at progress 0

function buildAt(progress: number) {
  const rings = CORE + (RINGS - CORE) * progress;
  // Each ridge lights once the growth has passed it.
  const lit = ACCENTS.map(([ring]) => smooth((rings - ring - 2) / 4));
  return { rings: rings + FADE, lit, fade: FADE };
}

export function FingerprintIcon({ progress }: { progress: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const build = useRef(buildAt(progress));

  useEffect(() => {
    build.current = buildAt(progress);
  }, [progress]);

  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext('2d');
    if (!element || !ctx) return;
    const dots = buildDots();
    let surface: Surface | null = null;
    let visible = false;
    let frame = 0;
    let time = 0;
    let last = performance.now();

    const resize = new ResizeObserver(() => {
      surface = createSurface(element, ctx);
    });
    resize.observe(element);

    const tick = (now: number) => {
      time += Math.min(0.05, (now - last) / 1000);
      last = now;
      if (surface) {
        // Wide: the print sits in the right half; narrow: centred.
        const wide = element.clientWidth >= 760;
        render(ctx, surface, dots, time, build.current, {
          centerX: wide ? 0.69 : 0.5,
          maxWidth: wide ? 0.44 : 0.9,
          size: 0.85,
        });
      }
      frame = visible ? requestAnimationFrame(tick) : 0;
    };
    const watch = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      if (visible && !frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    });
    watch.observe(element);

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      watch.disconnect();
    };
  }, []);

  return <canvas ref={canvas} className="dyania-fingerprint" />;
}
