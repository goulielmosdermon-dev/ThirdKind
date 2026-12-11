'use client';

import { useEffect, useRef } from 'react';

const DURATION = 0.5;
const STAGGER = 0.01;
const HOLD = 2;
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const easeOut = (value: number) => 1 - (1 - clamp(value)) ** 2;

export function StorySequence({ passages }: { passages: string[] }) {
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    const section = root.current;
    if (!section) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const slides = [
      ...section.querySelectorAll<HTMLElement>('[data-story-passage]'),
    ];
    const characters = slides.map((slide) => [
      ...slide.querySelectorAll<HTMLElement>('[data-character]'),
    ]);
    // Each scroll-driven passage has an entrance, a two-second timeline hold,
    // and an exit. Character staggering runs across the whole passage.
    const timings = characters.map(
      (chars) => DURATION + (chars.length - 1) * STAGGER,
    );
    const lengths = timings.map((duration) => duration * 2 + HOLD);
    const total = lengths.reduce((a, b) => a + b, 0);
    let frame = 0;
    const update = () => {
      frame = 0;
      if (reduced.matches) {
        slides.forEach((slide) => slide.removeAttribute('style'));
        return;
      }
      const rect = section.getBoundingClientRect();
      const progress = clamp(
        -rect.top / Math.max(1, rect.height - innerHeight),
      );
      const time = progress * total;
      let start = 0;
      slides.forEach((slide, index) => {
        const entrance = timings[index]!;
        const length = lengths[index]!;
        const local = time - start;
        const active = local >= 0 && local <= length;
        slide.style.visibility = active ? 'visible' : 'hidden';
        slide.style.transform = `translateY(${(1 - easeOut(local / entrance)) * 28 - easeOut((local - entrance - HOLD) / entrance) * 28}vh)`;
        characters[index]!.forEach((character, charIndex) => {
          const enter = easeOut((local - charIndex * STAGGER) / DURATION);
          const exit = easeOut(
            (local - entrance - HOLD - charIndex * STAGGER) / DURATION,
          );
          character.style.opacity = String((0.15 + enter * 0.85) * (1 - exit));
        });
        start += length;
      });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const resize = new ResizeObserver(schedule);
    resize.observe(section);
    addEventListener('scroll', schedule, { passive: true });
    addEventListener('resize', schedule);
    reduced.addEventListener('change', schedule);
    update();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      removeEventListener('scroll', schedule);
      removeEventListener('resize', schedule);
      reduced.removeEventListener('change', schedule);
    };
  }, [passages]);

  return (
    <section
      ref={root}
      id="giant-story"
      className="canvvs-story"
      aria-label="GIANT film story"
      style={{ '--passage-count': passages.length } as React.CSSProperties}
    >
      <div className="canvvs-story-frame">
        {passages.map((passage) => (
          <p
            key={passage}
            className="canvvs-story-passage"
            data-story-passage
            aria-label={passage}
          >
            <span aria-hidden="true">
              {passage.split(' ').map((word, wordIndex) => (
                <span className="canvvs-story-word" key={wordIndex}>
                  {[...word].map((character, index) => (
                    <span data-character key={index}>
                      {character}
                    </span>
                  ))}
                  {wordIndex < passage.split(' ').length - 1 ? '\u00a0' : ''}
                </span>
              ))}
            </span>
          </p>
        ))}
      </div>
    </section>
  );
}
