'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';

import styles from './lifestyle.module.css';

const pixelsPerSecond = 80;

export function ReferenceStrip({
  title,
  images,
  singleRow = false,
  lazy = false,
}: {
  title: string;
  images: { src: string; alt: string; video?: string }[];
  singleRow?: boolean;
  /** Load the frames only once the strip is close to the screen, so a long
   *  page doesn't spend its bandwidth on a strip far below. */
  lazy?: boolean;
}) {
  const stripRef = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(!lazy);

  useEffect(() => {
    const strip = stripRef.current;
    if (near || !strip) return;
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setNear(true);
      },
      { rootMargin: '100% 0px' },
    );
    watch.observe(strip);
    return () => watch.disconnect();
  }, [near]);
  const midpoint = Math.ceil(images.length / 2);
  const rows = singleRow
    ? [images]
    : [images.slice(0, midpoint), images.slice(midpoint)];

  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;

    const rows = Array.from(
      strip.querySelectorAll<HTMLDivElement>('[data-direction]'),
      (track) => ({
        track,
        sequence: track.firstElementChild!,
        width: 0,
        offset: 0,
      }),
    );

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let lastTime: number | undefined;

    const tick = (time: number) => {
      const elapsed = Math.min((time - (lastTime ?? time)) / 1000, 0.05);
      lastTime = time;
      const distance = pixelsPerSecond * elapsed;
      for (const row of rows) {
        if (row.width === 0) continue;
        // A shift of one full sequence displays the same images at the seam.
        row.offset = (row.offset + distance) % row.width;
        const x =
          row.track.dataset.direction === 'left'
            ? -row.offset
            : row.offset - row.width;
        row.track.style.transform = `translateX(${x}px)`;
      }
      frame = requestAnimationFrame(tick);
    };

    const syncMotion = () => {
      cancelAnimationFrame(frame);
      lastTime = undefined;
      rows.forEach(({ track }) => track.style.removeProperty('transform'));
      if (!motion.matches) frame = requestAnimationFrame(tick);
    };

    const measure = () => {
      for (const row of rows) {
        const width = row.sequence.getBoundingClientRect().width;
        row.offset = row.width > 0 ? (row.offset / row.width) * width : 0;
        row.width = width;
      }
    };
    const resize = new ResizeObserver(measure);
    rows.forEach(({ sequence }) => resize.observe(sequence));
    measure();
    motion.addEventListener('change', syncMotion);
    syncMotion();

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      motion.removeEventListener('change', syncMotion);
    };
  }, []);

  return (
    <div
      ref={stripRef}
      className={`${styles.strip}${singleRow ? ` ${styles.tallStrip}` : ''}`}
      role="region"
      aria-label={`${title} references`}
      tabIndex={0}
    >
      {rows.map((row, index) => {
        const direction = index === 0 ? 'left' : 'right';
        return (
          <div
            key={direction}
            className={styles.track}
            data-direction={direction}
          >
            {[false, true].map((duplicate) => (
              <ul
                key={String(duplicate)}
                className={styles.frames}
                aria-hidden={duplicate || undefined}
              >
                {row.map(({ src, alt, video }) => (
                  <li key={src}>
                    {!near ? null : video ? (
                      <video
                        src={video}
                        poster={src}
                        aria-label={duplicate ? undefined : alt}
                        autoPlay
                        loop
                        muted
                        playsInline
                      />
                    ) : (
                      <Image
                        src={src}
                        alt={duplicate ? '' : alt}
                        fill
                        unoptimized
                        loading="eager"
                        sizes="(max-width: 744px) 86vw, 640px"
                      />
                    )}
                  </li>
                ))}
              </ul>
            ))}
          </div>
        );
      })}
    </div>
  );
}
