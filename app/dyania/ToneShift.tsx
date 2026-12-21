'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

// A section that arrives in one tone and eases into the other (`to`) as it
// comes into view, and keeps it once scrolled past, so the page fades
// between dark and light instead of cutting.
export function ToneShift({
  className,
  labelledBy,
  to = 'light',
  children,
}: {
  className: string;
  labelledBy: string;
  to?: 'light' | 'dark';
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const [reached, setReached] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    // Reached once its top passes 60% down the screen. Checked on every
    // scroll rather than by visibility, so a fast jump past still counts.
    let frame = 0;
    const check = () => {
      frame = 0;
      setReached(
        element.getBoundingClientRect().top < window.innerHeight * 0.6,
      );
    };
    const request = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    check();
    window.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', request);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', request);
      window.removeEventListener('resize', request);
    };
  }, []);

  return (
    <section
      ref={ref}
      className={className}
      aria-labelledby={labelledBy}
      data-tone={reached === (to === 'light') ? 'light' : 'dark'}
    >
      {children}
    </section>
  );
}
