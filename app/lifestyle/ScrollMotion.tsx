'use client';

import { useEffect } from 'react';

import styles from './lifestyle.module.css';

const clamp = (value: number) => Math.max(0, Math.min(1, value));

export function ScrollMotion() {
  useEffect(() => {
    const page = document.querySelector<HTMLElement>(`.${styles.page}`);
    if (!page) return;

    const header = page.querySelector<HTMLElement>(
      '[aria-labelledby="wellness-title"]',
    );
    const openingLine = page.querySelector<HTMLElement>(
      '[aria-labelledby="episodes"]',
    );
    const lines = [
      page.querySelector<HTMLElement>(
        '[aria-label="Interview subjects and approach"]',
      ),
      page.querySelector<HTMLElement>('[aria-labelledby="service"]'),
      page.querySelector<HTMLElement>(`.${styles.timeline}`),
    ].filter((element): element is HTMLElement => element !== null);
    const words = Array.from(
      page.querySelectorAll<HTMLElement>(`.${styles.indexWord}`),
    );
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let previousTime = performance.now();
    const values = new WeakMap<HTMLElement, Map<string, number>>();

    const update = (now = performance.now()) => {
      const elapsed = Math.min(64, Math.max(1, now - previousTime));
      previousTime = now;
      const blend = 1 - Math.exp(-elapsed / 140);
      let settling = false;
      const smooth = (
        element: HTMLElement,
        property: string,
        target: number,
        unit = '',
      ) => {
        let properties = values.get(element);
        if (!properties) {
          properties = new Map();
          values.set(element, properties);
        }
        const current = properties.get(property) ?? target;
        const next =
          Math.abs(target - current) < 0.001
            ? target
            : current + (target - current) * blend;
        if (next !== target) settling = true;
        properties.set(property, next);
        element.style.setProperty(property, String(next) + unit);
      };
      frame = 0;
      if (motion.matches) {
        delete page.dataset.scrollMotion;
        return;
      }

      const viewport = window.innerHeight;
      if (header && openingLine) {
        const rect = header.getBoundingClientRect();
        smooth(
          openingLine,
          '--draw-progress',
          clamp(-rect.top / (rect.height * 0.6)),
        );
      }

      for (const section of lines) {
        const top = section.getBoundingClientRect().top;
        const progress = clamp((viewport * 0.78 - top) / (viewport * 0.33));
        smooth(section, '--draw-progress', progress);
      }

      for (const word of words) {
        const rect = word.getBoundingClientRect();
        const entering = clamp((viewport * 0.5 - rect.top) / (viewport * 0.12));
        const leaving = clamp(
          (rect.bottom - viewport * 0.12) / (viewport * 0.14),
        );
        const opacity = Math.min(entering, leaving);
        smooth(word, '--word-opacity', opacity);
        smooth(word, '--word-offset', (1 - entering) * 12, 'px');
      }

      page.dataset.scrollMotion = 'active';
      if (settling) frame = requestAnimationFrame(update);
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    const resize = new ResizeObserver(schedule);
    resize.observe(page);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    motion.addEventListener('change', schedule);
    update();

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      motion.removeEventListener('change', schedule);
      delete page.dataset.scrollMotion;
    };
  }, []);

  return null;
}
