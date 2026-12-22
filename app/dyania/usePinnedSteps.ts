'use client';

import { useEffect, useRef, useState } from 'react';

// For a tall section with a sticky inner frame. Scroll through it is measured
// in "steps" (0 to `steps`); the returned step glides towards the scroll
// position, so wheel ticks and trackpad jumps become one continuous motion.
// `entered` turns true once the section is a little way into the screen, so
// its first content is already revealing by the time it pins.

// How quickly the step catches up with the scroll (higher is snappier).
const GLIDE = 14;

const clamp = (value: number) => Math.min(1, Math.max(0, value));

export function usePinnedSteps<T extends HTMLElement>(steps: number) {
  const track = useRef<T>(null);
  const [step, setStep] = useState(0);
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    const element = track.current;
    if (!element) return;
    const watch = new IntersectionObserver(
      ([entry]) => setEntered(entry?.isIntersecting ?? false),
      { rootMargin: '0px 0px -35% 0px' },
    );
    watch.observe(element);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    let frame = 0;
    let target = 0;
    let current = 0;
    let last = 0;
    const read = () => {
      const element = track.current;
      if (!element) return 0;
      const { top, height } = element.getBoundingClientRect();
      const range = height - window.innerHeight;
      return range > 0 ? clamp(-top / range) * steps : 0;
    };
    const tick = (now: number) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      current += (target - current) * (1 - Math.exp(-dt * GLIDE));
      if (Math.abs(target - current) < 0.0005) current = target;
      setStep(current);
      frame = current === target ? 0 : requestAnimationFrame(tick);
    };
    const request = () => {
      target = read();
      if (!frame) {
        last = 0;
        frame = requestAnimationFrame(tick);
      }
    };
    current = target = read();
    frame = requestAnimationFrame(tick);
    window.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', request);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', request);
      window.removeEventListener('resize', request);
    };
  }, [steps]);

  // Scrolls the page so the step lands on `to`; the glide then plays the
  // change exactly as scrolling there by hand would.
  const goTo = (to: number) => {
    const element = track.current;
    if (!element) return;
    const { top, height } = element.getBoundingClientRect();
    const range = height - window.innerHeight;
    if (range <= 0) return;
    const y = window.scrollY + top + clamp(to / steps) * range;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: y, behavior: still ? 'auto' : 'smooth' });
  };

  return { track, step, entered, goTo };
}
