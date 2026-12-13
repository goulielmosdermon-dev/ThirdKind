'use client';

import { motion, useReducedMotion } from 'motion/react';
import { useLayoutEffect, useRef, useState } from 'react';

import { MOTION } from '@/lib/motion/tokens';
import { EDITORIAL_LINE } from '@/lib/type/display';

/**
 * Each member's bio, keyed by name, as a run of short lines: the panel brings
 * them in one at a time, the same way a portrait's name rises on hover, so a
 * line is the unit of reveal. No names here: the portrait beside the panel
 * already carries the name and role.
 */
export const TEAM_BIOS: Record<string, string[]> = {
  'Goulielmos Dermon': [
    'A filmmaker and producer working across film and commercial projects.',
    'He founded ThirdKind, a creative agency built on cinematic storytelling for brands and their audiences alike.',
  ],
  'Gonçalo Claro Da Fonseca': [
    'A filmmaker and producer.',
    'His technical expertise and hands-on approach make him a reliable, versatile presence at every stage of production.',
  ],
  'Daria Dikalo': [
    'A production manager across major film and television.',
    'The Last Kingdom, Halo, The Continental and Poor Things among them.',
    'She brings sharp organisation and a love of storytelling to every set.',
  ],
  'Tejas Ewing': [
    'A screenwriter and filmmaker from journalism, theatre and climate advocacy.',
    'He writes elevated genre stories that challenge, entertain and start conversations.',
    'Work made to stay with an audience long after the credits roll.',
  ],
  'Carrie Penn': [
    'A London-based composer and orchestrator for film, television, games and theatre.',
    'MA, National Film and Television School. BA in Music, Oxford.',
    'Recent work: Hooked (Slamdance), Goodbye Mama (This Is England) and the game Tulou.',
    'She began in theatre with two full-length musicals, among them Persephone, nominated for Best New Production by Broadway World.',
  ],
};

const lines = {
  off: { transition: { staggerChildren: 0 } },
  on: { transition: { staggerChildren: 0.08, delayChildren: 0.18 } },
};

function Line({
  children,
  className,
  style,
}: {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  const reduced = useReducedMotion() ?? false;
  return (
    <span className="block overflow-hidden pt-[0.12em] pb-[0.2em]">
      <motion.span
        className={`block ${className ?? ''}`}
        style={style}
        variants={{
          off: { y: '110%', transition: { duration: MOTION.reduced } },
          on: {
            y: '0%',
            transition: {
              duration: reduced ? MOTION.reduced : 0.6,
              ease: MOTION.easeOut,
            },
          },
        }}
      >
        {children}
      </motion.span>
    </span>
  );
}

/**
 * A member's bio, set left in white on ink and centred top to bottom.
 * The panel itself fades in first; the copy trickles in after it.
 *
 * On a wide screen the portrait's own name and role travel across into the
 * panel's bottom-left corner. Both cells clip, so the label vanishes into the
 * gutter on one side and comes out of it on the other: it passes behind the
 * grid line rather than over it. `from` is the side of the panel the portrait
 * is on, and so the edge the label arrives through. On a phone the panel opens
 * under the portrait, so the label drops through the top edge instead and
 * heads the bio.
 */
export function TeamBio({
  name,
  role,
  from,
  onClose,
  className,
}: {
  name: string;
  role?: string;
  from?: 'left' | 'right' | 'top';
  onClose: () => void;
  className?: string;
}) {
  const reduced = useReducedMotion() ?? false;
  const bio = TEAM_BIOS[name] ?? [];
  // The text stops where the label starts: measured, because a name can take
  // one line or two depending on the width it is given.
  const labelRef = useRef<HTMLDivElement>(null);
  const [labelHeight, setLabelHeight] = useState(0);
  useLayoutEffect(() => {
    const label = labelRef.current;
    if (!label) {
      return;
    }
    const measure = () => setLabelHeight(label.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(label);
    return () => observer.disconnect();
  }, []);
  // The label keeps a portrait's exact width (half the panel less half the
  // gutter), so its name breaks as it did on the portrait. From the left it
  // waits one width off; from the right it starts past the far edge, two
  // widths and the gutter off, and runs the panel.
  const offstage = from === 'left' ? '-100%' : '210%';
  const sideways = from === 'left' || from === 'right';
  const labelCopy = (
    <>
      <span
        className="font-display block pt-[0.12em] pb-[0.05em] leading-tight"
        style={{ fontSize: EDITORIAL_LINE }}
      >
        {name}
      </span>
      <span className="mt-0 block font-sans text-[0.85rem] leading-snug text-white/80">
        {role}
      </span>
    </>
  );
  const labelTransition = {
    duration: reduced ? MOTION.reduced : from === 'right' ? 0.8 : 0.6,
    delay: reduced ? 0 : 0.22,
    ease: MOTION.easeOut,
  };
  return (
    <motion.div
      role="region"
      aria-label={`${name}, biography`}
      data-surface="dark"
      className={`overflow-hidden bg-night ${
        // On a phone the bio opens under the portrait: give it room to read.
        from === 'top' ? 'flex min-h-[75svh] flex-col' : ''
      } ${className ?? 'relative'}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduced ? MOTION.reduced : 0.3 }}
    >
      {from === 'top' && role ? (
        <motion.div
          aria-hidden="true"
          className="pointer-events-none flex flex-col items-start px-10 pt-10 pr-16 text-white"
          initial={reduced ? { opacity: 0 } : { y: '-100%' }}
          animate={reduced ? { opacity: 1 } : { y: '0%' }}
          exit={reduced ? { opacity: 0 } : { y: '-100%' }}
          transition={labelTransition}
        >
          {labelCopy}
        </motion.div>
      ) : null}
      <motion.div
        // my-auto rather than justify-center: centred while it fits, and when a
        // long bio does not, it scrolls from its first line instead of losing it.
        // With a label in the corner the text stops above it, so a bio that
        // scrolls never runs underneath the name.
        className={`flex flex-col overflow-y-auto overscroll-contain text-white ${
          sideways
            ? 'absolute inset-x-0 top-0 px-[clamp(1.25rem,2.6cqi,2.5rem)] pt-[clamp(1.25rem,2.6cqi,2.5rem)] pb-2'
            : from === 'top'
              ? 'flex-1 px-10 pt-8 pb-12'
              : 'h-full px-[clamp(1.25rem,2.6cqi,2.5rem)] pt-[clamp(1.25rem,2.6cqi,2.5rem)] pb-[clamp(1.25rem,2.6cqi,2.5rem)]'
        }`}
        style={sideways ? { bottom: labelHeight } : undefined}
        variants={lines}
        initial="off"
        animate="on"
      >
        <div className="my-auto flex max-w-[40rem] flex-col gap-[0.55em] font-sans text-[clamp(1.2rem,1.75cqi,1.6rem)] leading-[1.3]">
          {bio.map((line) => (
            <Line key={line}>{line}</Line>
          ))}
        </div>
      </motion.div>
      {sideways && role ? (
        <motion.div
          ref={labelRef}
          aria-hidden="true"
          className={`pointer-events-none absolute bottom-0 left-0 flex w-[calc(50%-0.75rem)] flex-col items-start px-[clamp(1.25rem,2.6cqi,2.5rem)] pt-[clamp(0.25rem,0.6cqi,0.5rem)] pb-[clamp(1.25rem,2.6cqi,2.5rem)] text-white`}
          initial={reduced ? { opacity: 0 } : { x: offstage }}
          animate={reduced ? { opacity: 1 } : { x: '0%' }}
          exit={reduced ? { opacity: 0 } : { x: offstage }}
          transition={labelTransition}
        >
          {labelCopy}
        </motion.div>
      ) : null}
      <button
        type="button"
        aria-label={`Close ${name}’s bio`}
        className="absolute top-2 right-2 flex h-11 w-11 items-center justify-center text-2xl leading-none text-white"
        onClick={onClose}
      >
        ×
      </button>
    </motion.div>
  );
}
