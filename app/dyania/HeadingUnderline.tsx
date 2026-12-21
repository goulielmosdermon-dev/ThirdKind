'use client';

import { useEffect } from 'react';

// Draws one hand-drawn underline per visual line under the opening heading's
// underlined words (marked __like this__ in the copy), instead of a stroke per
// word. Reveal groups the words into .ln lines after layout, and regroups on
// resize by rewriting them, so the strokes are rebuilt whenever that happens.

const SELECTOR = '.collab-proposal-heading';

function build(heading: Element) {
  for (const line of heading.querySelectorAll<HTMLElement>('.ln__i')) {
    if (line.querySelector('.dyania-underline')) continue;
    const words = line.querySelectorAll<HTMLElement>('.w.underline');
    const first = words[0];
    const last = words[words.length - 1];
    if (!first || !last) continue;
    const box = line.getBoundingClientRect();
    const start = first.getBoundingClientRect().left - box.left;
    const end = last.getBoundingClientRect().right - box.left;
    const stroke = document.createElement('span');
    stroke.className = 'dyania-underline';
    stroke.setAttribute('aria-hidden', 'true');
    stroke.style.left = `${start}px`;
    stroke.style.width = `${end - start}px`;
    line.append(stroke);
  }
}

export function HeadingUnderline() {
  useEffect(() => {
    const heading = document.querySelector(SELECTOR);
    if (!heading) return;
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => build(heading));
    };
    const watch = new MutationObserver(schedule);
    watch.observe(heading, { childList: true, subtree: true });
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
    };
  }, []);

  return null;
}
