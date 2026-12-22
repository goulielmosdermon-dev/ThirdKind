'use client';

import type { CSSProperties } from 'react';

import { Reveal, type RevealState } from '../2000/Reveal';
import { FingerprintIcon } from './FingerprintIcon';
import { SlideArrows } from './SlideArrows';
import { usePinnedSteps } from './usePinnedSteps';

// Pinned like the five parts. WHY stays in view on the left while the
// sentences reveal under it one at a time, each replacing the last, and the
// fingerprint on the right grows with the scroll until the last sentence.
// Each sentence gets STEP of a screen's scrolling.
const SHOW = 0.3;
const STEP = 0.6;

export function WhySection({
  id,
  sentences,
}: {
  id: string;
  sentences: string[];
}) {
  const count = sentences.length;
  const steps = count + SHOW;
  const { track, step, entered, goTo } = usePinnedSteps<HTMLElement>(steps);
  const goToSlide = (index: number) => goTo(index + SHOW + 0.5);

  const shown = entered
    ? Math.min(count - 1, Math.max(0, Math.floor(step - SHOW)))
    : -1;
  const stateOf = (index: number): RevealState =>
    index === shown ? 'in' : index < shown ? 'above' : 'below';
  // Full once the last sentence is on screen.
  const progress = Math.min(1, step / (count - 1 + SHOW));

  return (
    <section
      ref={track}
      className="dyania-why"
      style={{ '--steps': steps, '--step-size': STEP } as CSSProperties}
      aria-labelledby={id}
    >
      <div className="dyania-why-sticky">
        <div className="dyania-why-shape" aria-hidden="true">
          <FingerprintIcon progress={progress} />
        </div>
        <div className="dyania-why-text">
          <h2
            id={id}
            className="dyania-parts-title"
            data-reveal={entered ? 'in' : 'below'}
          >
            <span className="ln">
              <span className="ln__i">WHY</span>
            </span>
            {/* A hand-drawn loop around WHY, in the opening underline's
                gradient; it draws itself once the title is in. The loop is
                pushed in and out along its length by broad, smooth waves so
                it wavers like a pen. */}
            <svg
              className="dyania-why-circle"
              viewBox="0 0 240 120"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient
                  id={`${id}-circle`}
                  gradientUnits="userSpaceOnUse"
                  x1="0"
                  y1="0"
                  x2="240"
                  y2="0"
                >
                  <stop offset="0" stopColor="#7cc4ff" />
                  <stop offset="1" stopColor="#c8fdd9" />
                </linearGradient>
              </defs>
              <path
                d="M197.2 18.6 C195.5 18.0 190.7 16.0 187.0 14.9 C183.2 13.9 179.0 13.0 174.6 12.3 C170.3 11.6 165.6 11.1 160.8 10.7 C156.1 10.3 151.1 10.1 146.0 10.0 C140.9 9.9 135.7 10.0 130.4 10.1 C125.2 10.2 119.8 10.5 114.5 10.9 C109.1 11.2 103.8 11.7 98.5 12.2 C93.2 12.8 87.9 13.5 82.8 14.2 C77.6 15.0 72.5 15.9 67.7 16.9 C62.8 17.9 58.1 19.1 53.6 20.4 C49.1 21.7 44.8 23.1 40.9 24.7 C36.9 26.3 32.8 28.2 30.0 29.9 C27.1 31.6 25.6 32.9 23.8 34.7 C22.1 36.4 20.6 38.3 19.4 40.3 C18.2 42.2 17.2 44.3 16.6 46.4 C15.9 48.4 15.5 50.6 15.4 52.7 C15.2 54.8 15.3 56.8 15.5 58.9 C15.8 61.0 16.3 63.0 16.9 65.0 C17.5 67.0 18.3 69.0 19.3 71.1 C20.3 73.1 21.4 75.1 22.8 77.2 C24.2 79.2 25.7 81.3 27.6 83.4 C29.4 85.4 31.4 87.6 33.8 89.6 C36.2 91.7 38.8 93.8 41.9 95.7 C44.9 97.7 48.1 99.6 51.9 101.3 C55.7 103.1 60.0 104.7 64.4 106.1 C68.9 107.5 73.7 108.8 78.6 109.9 C83.5 111.0 88.7 111.8 94.0 112.5 C99.3 113.1 104.7 113.6 110.2 113.8 C115.7 114.0 121.3 113.9 126.8 113.7 C132.3 113.4 137.9 112.9 143.4 112.2 C148.8 111.6 154.3 110.6 159.5 109.5 C164.8 108.5 170.0 107.2 174.9 105.7 C179.8 104.3 184.6 102.7 189.0 101.0 C193.5 99.3 197.8 97.4 201.7 95.4 C205.6 93.5 209.2 91.4 212.4 89.3 C215.7 87.2 218.9 84.8 221.0 82.8 C223.1 80.8 224.0 79.3 225.2 77.6 C226.3 75.8 227.3 74.0 228.1 72.2 C228.9 70.4 229.4 68.5 229.8 66.6 C230.1 64.7 230.3 62.8 230.2 60.8 C230.1 58.8 229.8 56.7 229.3 54.7 C228.7 52.7 227.9 50.6 226.8 48.6 C225.7 46.5 224.3 44.5 222.7 42.6 C221.0 40.6 219.1 38.7 217.0 36.9 C214.8 35.0 212.4 33.3 209.8 31.6 C207.1 30.0 204.2 28.4 201.1 26.9 C198.0 25.4 194.6 24.0 191.0 22.7 C187.4 21.4 182.6 20.0 179.4 19.1 C176.3 18.2 174.5 17.9 172.0 17.3 C169.4 16.7 166.8 16.0 164.1 15.5 C161.5 14.9 158.8 14.3 156.0 13.7 C153.3 13.1 150.5 12.5 147.7 12.0 C145.0 11.5 142.1 11.0 139.3 10.6 C136.5 10.1 133.7 9.7 130.9 9.4 C128.1 9.2 125.4 8.9 122.6 8.8 C119.9 8.7 117.2 8.7 114.5 8.8 C111.9 8.9 109.3 9.2 106.8 9.5 C104.3 9.9 101.9 10.4 99.6 10.9 C97.3 11.5 95.1 12.2 93.1 13.0 C91.1 13.8 88.4 15.2 87.4 15.7"
                pathLength={1}
                fill="none"
                stroke={`url(#${id}-circle)`}
                strokeWidth="3"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          </h2>
          <div className="dyania-why-sentences">
            {sentences.map((sentence, index) => (
              <div
                key={sentence}
                className="dyania-why-sentence"
                data-state={stateOf(index)}
                aria-hidden={index !== shown}
              >
                <Reveal
                  lines={[sentence]}
                  className="collab-copy dyania-parts-body"
                  state={stateOf(index)}
                  stagger={0.07}
                />
              </div>
            ))}
          </div>
          <SlideArrows
            index={shown}
            count={count}
            onGo={goToSlide}
            label="Why, sentence by sentence"
          />
        </div>
      </div>
    </section>
  );
}
