'use client';

import { useEffect, useRef, useState } from 'react';

// "To sum up": the points in a column with a dot in the gutter beside the
// one being read. The point nearest the middle of the screen is the current
// one; the dot glides to it and the point lights up in its colour.

// Each point lights up in its own colour, cycling blue, green, purple and
// light pink; the dot takes the colour of the point it sits beside.
const COLOURS = ['#7cc4ff', '#4ee08a', '#8f9bff', '#ffc6ec'];

export function SummaryList({ points }: { points: string[] }) {
  const list = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [dotY, setDotY] = useState<number | null>(null);

  useEffect(() => {
    const element = list.current;
    if (!element) return;
    const items = Array.from(element.querySelectorAll<HTMLLIElement>('li'));
    let frame = 0;

    const update = () => {
      frame = 0;
      // Read against the middle of the screen, but near the end of the page
      // the last points can never get there, so the line slides down as
      // the scroll runs out and reaches the bottom edge at the very end.
      const left =
        document.documentElement.scrollHeight -
        window.scrollY -
        window.innerHeight;
      const half = window.innerHeight / 2;
      const middle = half + Math.max(0, half - left);
      let best = 0;
      let bestDistance = Infinity;
      items.forEach((item, index) => {
        const box = item.getBoundingClientRect();
        const distance = Math.abs(box.top + box.height / 2 - middle);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = index;
        }
      });
      const item = items[best];
      if (!item) return;
      setActive(best);
      setDotY(item.offsetTop + item.offsetHeight / 2);
    };
    const request = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', request);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', request);
      window.removeEventListener('resize', request);
    };
  }, []);

  return (
    <div ref={list} className="collab-copy dyania-sum">
      <span
        className="dyania-sum-dot"
        aria-hidden="true"
        style={
          dotY === null
            ? { opacity: 0 }
            : {
                transform: `translateY(${dotY}px)`,
                background: COLOURS[active % COLOURS.length],
              }
        }
      />
      <ul>
        {points.map((point, index) => (
          <li
            key={point}
            aria-current={index === active ? 'true' : undefined}
            style={{ ['--point' as string]: COLOURS[index % COLOURS.length] }}
          >
            {point}
          </li>
        ))}
      </ul>
    </div>
  );
}
