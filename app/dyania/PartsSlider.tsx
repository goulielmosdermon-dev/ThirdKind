'use client';

import Image from 'next/image';
import type { CSSProperties } from 'react';

import { Reveal, type RevealState } from '../2000/Reveal';
import { SlideArrows } from './SlideArrows';
import { usePinnedSteps } from './usePinnedSteps';

export type Part = {
  title: string;
  body: string;
  image?: { src: string; w: number; h: number; alt: string };
};

// Scroll is measured in "steps": one viewport of scrolling each.
// The first part shows as soon as the section scrolls into view; part i
// (i > 0) takes over at step i + SHOW, and the last part holds until the
// section scrolls away. Text changes are timed
// transitions (heading, then the body line by line), not scrubbed by the
// scroll, so they always play out smoothly.
const SHOW = 0.3;

export function PartsSlider({ parts }: { parts: Part[] }) {
  const count = parts.length;
  // Each part gets one full step, the last one included.
  const steps = count + SHOW;
  const { track, step, entered, goTo } = usePinnedSteps<HTMLElement>(steps);
  const goToSlide = (index: number) => goTo(index + SHOW + 0.5);

  const shown = entered
    ? Math.min(count - 1, Math.max(0, Math.floor(step - SHOW)))
    : -1;
  const stateOf = (index: number): RevealState =>
    index === shown ? 'in' : index < shown ? 'above' : 'below';

  return (
    <section
      ref={track}
      className="dyania-parts"
      style={{ '--steps': steps } as CSSProperties}
      aria-label="Five parts"
    >
      <div className="dyania-parts-sticky">
        {parts.map(({ title, image }, index) =>
          image ? (
            <div
              key={`${title}-image`}
              className="dyania-parts-media"
              data-state={stateOf(index)}
              aria-hidden={index !== shown}
            >
              <div className="dyania-parts-frame">
                <Image
                  src={image.src}
                  alt={image.alt}
                  width={image.w}
                  height={image.h}
                  sizes="50vw"
                  unoptimized
                />
              </div>
            </div>
          ) : null,
        )}

        {parts.map(({ title, body }, index) => (
          <div
            key={title}
            className="dyania-parts-slide"
            data-state={stateOf(index)}
            aria-hidden={index !== shown}
          >
            <h2 className="dyania-parts-title" data-reveal={stateOf(index)}>
              <span className="ln">
                <span className="ln__i">{title}</span>
              </span>
            </h2>
            <Reveal
              lines={[body]}
              className="collab-copy dyania-parts-body"
              state={stateOf(index)}
              stagger={0.07}
            />
          </div>
        ))}

        <SlideArrows
          index={shown}
          count={count}
          onGo={goToSlide}
          label="The five parts"
          className="dyania-parts-arrows"
        />
      </div>
    </section>
  );
}
